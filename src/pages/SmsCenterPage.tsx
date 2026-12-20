import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useGnDivisions, formatGnLabel } from '../components/GnDivisionSelect';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, LoadingState, Modal, StatusBadge } from '../components/ui';

interface SmsOverview {
  kpis: {
    totalSent: number;
    delivered: number;
    failed: number;
    pending: number;
    templatesCount: number;
    remainingCredits: number;
    accountBalanceLkr: number;
    senderId: string;
  };
  gateway: {
    id: string;
    provider: string;
    apiUrl: string;
    senderId: string;
    username?: string | null;
    hasPassword?: boolean;
    customHeadersJson?: string | null;
    maskedApiKey: string;
    isActive: boolean;
    lastTestedAt: string | null;
    lastTestStatus: string | null;
  } | null;
}

interface SmsTemplateItem {
  id: string;
  code: string;
  name: string;
  category: string;
  language: string;
  body: string;
}

interface SmsReportRow {
  id: string;
  recipientName: string;
  mobile: string;
  status: string;
  gatewayMessageId: string | null;
  gatewayResponse: string | null;
  smsMessage: { batchCode: string; mode: string; targetGroup: string };
}

export function SmsCenterPage() {
  const { hasPermission, notify } = useAuth();
  const { items: gnDivisionsList } = useGnDivisions();
  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as 'composer' | 'templates' | 'reports' | 'gateway') || 'composer';
  const preselectedMemberIds = searchParams.get('memberIds')?.split(',').filter(Boolean) || [];

  const [tab, setTab] = useState<'composer' | 'templates' | 'reports' | 'gateway'>(initialTab);
  const [overview, setOverview] = useState<SmsOverview | null>(null);
  const [templates, setTemplates] = useState<SmsTemplateItem[]>([]);
  const [reports, setReports] = useState<SmsReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Composer state
  const [mode, setMode] = useState<'SINGLE' | 'BULK'>(preselectedMemberIds.length > 0 ? 'BULK' : 'BULK');
  const [targetGroup, setTargetGroup] = useState(preselectedMemberIds.length > 0 ? 'SELECTED_MEMBERS' : '142 - Nikaweriya West');
  const [singleMobile, setSingleMobile] = useState('');
  const [singleName, setSingleName] = useState('');
  const [language, setLanguage] = useState<'en' | 'si' | 'ta'>('si');
  const [body, setBody] = useState(
    'නිකවැරටිය සමූපකාර සමිතිය: 2026-12-10 දින පෙ.ව. 10.00 ට මහා සභා රැස්වීම පැවැත්වේ. සියලුම සාමාජිකයින්ට සහභාගී වන ලෙස දන්වා සිටිමු.'
  );
  const [scheduledAt, setScheduledAt] = useState('');
  const [sending, setSending] = useState(false);

  // New/Edit/Delete template state
  const [tplOpen, setTplOpen] = useState(false);
  const [tplForm, setTplForm] = useState({ name: '', category: 'Notices', language: 'en' as 'en' | 'si' | 'ta', body: '' });
  const [viewTpl, setViewTpl] = useState<SmsTemplateItem | null>(null);
  const [editTpl, setEditTpl] = useState<SmsTemplateItem | null>(null);
  const [deleteTpl, setDeleteTpl] = useState<SmsTemplateItem | null>(null);
  const [deleteGatewayOpen, setDeleteGatewayOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Gateway form
  const [gwForm, setGwForm] = useState({
    provider: '',
    apiUrl: '',
    senderId: '',
    username: '',
    password: '',
    customHeadersJson: '',
    apiKey: '',
    isActive: true,
  });
  const [testMobile, setTestMobile] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, tpl, rep] = await Promise.all([
        apiFetch<SmsOverview>('/api/sms/overview'),
        apiFetch<{ templates: SmsTemplateItem[] }>('/api/sms/templates'),
        apiFetch<{ reports: SmsReportRow[] }>('/api/sms/reports'),
      ]);
      setOverview(ov);
      setTemplates(tpl.templates);
      setReports(rep.reports);
      if (ov.gateway) {
        setGwForm({
          provider: ov.gateway.provider,
          apiUrl: ov.gateway.apiUrl,
          senderId: ov.gateway.senderId,
          username: ov.gateway.username || '',
          password: '',
          customHeadersJson: ov.gateway.customHeadersJson || '',
          apiKey: '',
          isActive: ov.gateway.isActive,
        });
      }
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Failed to load SMS center');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const isUnicode = /[^\x00-\x7F]/.test(body);
  const perSeg = isUnicode ? 70 : 160;
  const multiSeg = isUnicode ? 67 : 153;
  const segments = body.length <= perSeg ? 1 : Math.ceil(body.length / multiSeg);

  const handleSendSms = async (action: 'SEND_NOW' | 'SAVE_DRAFT' | 'SCHEDULE') => {
    setSending(true);
    try {
      const res = await apiFetch<{ summary: { total: number; deliveredCount: number; failedCount: number } }>('/api/sms/send', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          targetGroup,
          singleMobile: mode === 'SINGLE' ? singleMobile : undefined,
          singleRecipientName: mode === 'SINGLE' ? singleName : undefined,
          memberIds: targetGroup === 'SELECTED_MEMBERS' ? preselectedMemberIds : undefined,
          body,
          language,
          action,
          scheduledAt: action === 'SCHEDULE' ? scheduledAt || new Date(Date.now() + 3600000).toISOString() : null,
        }),
      });
      notify(
        'success',
        action === 'SEND_NOW'
          ? `Dispatched to ${res.summary.total} recipient(s). Delivered: ${res.summary.deliveredCount}, Failed: ${res.summary.failedCount}.`
          : action === 'SCHEDULE'
          ? 'SMS campaign scheduled.'
          : 'SMS draft saved.'
      );
      await load();
      if (action === 'SEND_NOW') setTab('reports');
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'SMS dispatch failed');
    } finally {
      setSending(false);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/sms/templates', { method: 'POST', body: JSON.stringify(tplForm) });
      setTplOpen(false);
      setTplForm({ name: '', category: 'Notices', language: 'en', body: '' });
      notify('success', 'SMS template created.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Template creation failed');
    }
  };

  const handleTestGateway = async (withMobile: boolean) => {
    try {
      const res = await apiFetch<{ ok: boolean; lastTestStatus: string }>('/api/sms/gateway/test', {
        method: 'POST',
        body: JSON.stringify(withMobile ? { mobile: testMobile } : {}),
      });
      notify(res.ok ? 'success' : 'error', res.lastTestStatus);
      await load();
    } catch (e: unknown) {
      notify('error', e instanceof Error ? e.message : 'Gateway test failed');
    }
  };

  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/sms/gateway', { method: 'PUT', body: JSON.stringify(gwForm) });
      notify('success', 'SMS Gateway configuration saved securely.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Gateway update failed');
    }
  };

  const handleRetry = async (recipientId: string) => {
    try {
      await apiFetch(`/api/sms/reports/${recipientId}/retry`, { method: 'POST' });
      notify('success', 'Retry processed.');
      await load();
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Retry failed');
    }
  };

  if (loading || !overview) return <LoadingState label="Loading SMS Gateway & Messaging..." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
            <Link to="/dashboard" className="hover:text-light-primary">Dashboard</Link>
            <span>/</span>
            <span className="text-light-on-surface font-label">SMS Gateway &amp; Messaging</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-light-on-surface">SMS Gateway &amp; Bulk Communication</h1>
        </div>
        <span className="px-3 py-1.5 rounded bg-soft-gold-tint border border-soft-gold font-label text-label-md text-on-soft-gold-tint tabular-nums">
          Sender ID: {overview.kpis.senderId} • Balance: LKR {overview.kpis.accountBalanceLkr.toLocaleString()}
        </span>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6 gap-4">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Recipients</span>
          <div className="font-headline text-headline-lg tabular-nums">{overview.kpis.totalSent}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Delivered</span>
          <div className="font-headline text-headline-lg text-success tabular-nums">{overview.kpis.delivered}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Failed</span>
          <div className="font-headline text-headline-lg text-light-error tabular-nums">{overview.kpis.failed}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Pending</span>
          <div className="font-headline text-headline-lg text-warning tabular-nums">{overview.kpis.pending}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Remaining Credits</span>
          <div className="font-headline text-headline-lg text-light-primary tabular-nums">{overview.kpis.remainingCredits.toLocaleString()}</div>
        </article>
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4">
          <span className="font-label text-label-md text-light-on-surface-variant">Templates</span>
          <div className="font-headline text-headline-lg tabular-nums">{overview.kpis.templatesCount}</div>
        </article>
      </section>

      {/* Tabs Container */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
        <div role="tablist" className="flex overflow-x-auto border-b border-light-outline-variant bg-light-surface-container-low px-2">
          {[
            ['composer', 'Single & Bulk SMS'],
            ['templates', `SMS Templates (${templates.length})`],
            ['reports', 'Delivery Reports'],
            ['gateway', 'Gateway Configuration'],
          ].map(([k, lbl]) => {
            const active = tab === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(k as typeof tab)}
                className={`px-4 py-3 border-b-2 font-label text-label-md whitespace-nowrap ${
                  active ? 'border-light-primary text-light-primary' : 'border-transparent text-light-on-surface-variant'
                }`}
              >
                {lbl}
              </button>
            );
          })}
        </div>

        {/* TAB 1: COMPOSER */}
        {tab === 'composer' && (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 flex flex-col gap-4">
              <h2 className="font-headline text-title-lg">Recipient Selection</h2>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Send Mode</span>
                <select value={mode} onChange={(e) => setMode(e.target.value as 'SINGLE' | 'BULK')} className="rounded border border-light-outline-variant px-3 py-2 text-body-md">
                  <option value="BULK">Bulk SMS — By GN Division / Group</option>
                  <option value="SINGLE">Single SMS — Individual Recipient</option>
                </select>
              </label>

              {mode === 'SINGLE' ? (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md">Recipient Mobile Number *</span>
                    <input type="tel" value={singleMobile} onChange={(e) => setSingleMobile(e.target.value)} placeholder="077 412 8890" className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-md" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md">Recipient Name (Optional)</span>
                    <input type="text" value={singleName} onChange={(e) => setSingleName(e.target.value)} placeholder="e.g. W. M. Ruwan Bandara" className="rounded border border-light-outline-variant px-3 py-2 text-body-md" />
                  </label>
                </>
              ) : (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Target Audience</span>
                  <select value={targetGroup} onChange={(e) => setTargetGroup(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2 text-body-md">
                    {preselectedMemberIds.length > 0 && (
                      <option value="SELECTED_MEMBERS">Selected Directory Members ({preselectedMemberIds.length})</option>
                    )}
                    {gnDivisionsList.map((g) => {
                      const label = formatGnLabel(g);
                      return (
                        <option key={g.id} value={label}>
                          GN: {label}
                        </option>
                      );
                    })}
                    <option value="SC:Nikaweriya Head Office">Service Center: Nikaweriya Head Office</option>
                    <option value="SC:Kotawehera Branch">Service Center: Kotawehera Branch</option>
                    <option value="SC:Rasnayakapura Center">Service Center: Rasnayakapura Center</option>
                    <option value="CAT:Ordinary Member — Class A">Category: Ordinary Member Class A</option>
                    <option value="CAT:Associate Member — Class B">Category: Associate Member Class B</option>
                    <option value="ALL_ACTIVE">All Active Members</option>
                    <option value="ALL_OFFICERS">All Active Officers &amp; Staff</option>
                  </select>
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Language</span>
                <select value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'si' | 'ta')} className="rounded border border-light-outline-variant px-3 py-2 text-body-md">
                  <option value="si">සිංහල (Sinhala Unicode)</option>
                  <option value="ta">தமிழ் (Tamil Unicode)</option>
                  <option value="en">English (GSM-7)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Schedule Time (Optional)</span>
                <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-sm" />
              </label>
            </div>

            <div className="lg:col-span-7 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-title-lg">Message Composer (Sinhala / Tamil / English)</h2>
                <span className="font-mono text-body-sm text-light-on-surface-variant tabular-nums">
                  {body.length} chars • {segments} {isUnicode ? 'Unicode' : 'GSM'} segment(s)
                </span>
              </div>
              <textarea
                rows={6}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
              {hasPermission('sms:create') && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleSendSms('SAVE_DRAFT')}
                      className="px-3.5 py-2 rounded border border-light-outline-variant font-label text-label-md"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleSendSms('SCHEDULE')}
                      className="px-3.5 py-2 rounded border border-light-outline-variant font-label text-label-md"
                    >
                      Schedule SMS
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleSendSms('SEND_NOW')}
                    className="btn-green px-5 py-2 rounded font-label text-label-md"
                  >
                    {sending ? 'Sending...' : 'Confirm & Send Now'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: TEMPLATES */}
        {tab === 'templates' && (
          <div className="p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-md">Trilingual SMS Templates</h2>
              {hasPermission('sms:create') && (
                <button
                  type="button"
                  onClick={() => setTplOpen(true)}
                  className="btn-green px-3.5 py-2 rounded font-label text-label-md"
                >
                  + New Template
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => (
                <div key={tpl.id} className="p-4 rounded border border-light-outline-variant flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md text-light-primary">{tpl.name}</span>
                      <span className="font-mono text-label-sm uppercase px-2 py-0.5 rounded bg-light-surface-container">{tpl.language}</span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1">{tpl.body}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
                    <CrudButtons
                      compact
                      canEdit={hasPermission('sms:edit')}
                      canDelete={hasPermission('sms:delete')}
                      onView={() => setViewTpl(tpl)}
                      onEdit={() => setEditTpl({ ...tpl })}
                      onDelete={() => setDeleteTpl(tpl)}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setBody(tpl.body);
                        setLanguage((tpl.language as 'en' | 'si' | 'ta') || 'en');
                        setTab('composer');
                      }}
                      className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container"
                    >
                      Use Template
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: REPORTS */}
        {tab === 'reports' && (
          <div className="p-5 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-2.5 font-label text-label-md">Message ID</th>
                  <th className="px-4 py-2.5 font-label text-label-md">Recipient</th>
                  <th className="px-4 py-2.5 font-label text-label-md">Mobile</th>
                  <th className="px-4 py-2.5 font-label text-label-md">Status</th>
                  <th className="px-4 py-2.5 font-label text-label-md">Gateway Response</th>
                  <th className="px-4 py-2.5 font-label text-label-md text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {reports.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono text-mono-md">{r.gatewayMessageId || r.smsMessage.batchCode}</td>
                    <td className="px-4 py-2.5">{r.recipientName}</td>
                    <td className="px-4 py-2.5 font-mono text-body-sm">{r.mobile}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-2.5 font-mono text-body-sm text-light-on-surface-variant">{r.gatewayResponse}</td>
                    <td className="px-4 py-2.5 text-right">
                      {r.status === 'FAILED' && hasPermission('sms:create') && (
                        <button
                          type="button"
                          onClick={() => handleRetry(r.id)}
                          className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container"
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: GATEWAY CONFIGURATION */}
        {tab === 'gateway' && (
          <form onSubmit={handleSaveGateway} className="p-6 flex flex-col gap-4 max-w-2xl">
            <h2 className="font-headline text-title-lg">External SMS Gateway Configuration</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              API keys are encrypted at rest on the central server with AES-256-GCM and never exposed in frontend responses.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Gateway Provider</span>
                <input type="text" value={gwForm.provider} onChange={(e) => setGwForm({ ...gwForm, provider: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 text-body-md" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Sender ID</span>
                <input type="text" value={gwForm.senderId} onChange={(e) => setGwForm({ ...gwForm, senderId: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-md" />
              </label>
              <label className="md:col-span-2 flex flex-col gap-1">
                <span className="font-label text-label-md">Provider Endpoint URL</span>
                <input type="url" value={gwForm.apiUrl} onChange={(e) => setGwForm({ ...gwForm, apiUrl: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-md" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">API Key (Stored: {overview.gateway?.maskedApiKey})</span>
                <input type="password" placeholder="Enter new API key to rotate..." value={gwForm.apiKey} onChange={(e) => setGwForm({ ...gwForm, apiKey: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-md" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Last Connection Check</span>
                <input type="text" readOnly value={overview.gateway?.lastTestStatus || 'Ready'} className="rounded border border-light-outline-variant bg-success-container text-on-success-container px-3 py-2 font-label text-body-sm" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Gateway Username (Optional)</span>
                <input type="text" value={gwForm.username} onChange={(e) => setGwForm({ ...gwForm, username: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-md" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Gateway Password ({overview.gateway?.hasPassword ? 'Configured' : 'Optional'})</span>
                <input type="password" placeholder="Enter new password to update..." value={gwForm.password} onChange={(e) => setGwForm({ ...gwForm, password: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-md" />
              </label>
              <label className="md:col-span-2 flex flex-col gap-1">
                <span className="font-label text-label-md">Custom REST Headers (JSON, optional)</span>
                <input type="text" placeholder='{"X-Custom-Tenant":"nikaweriya"}' value={gwForm.customHeadersJson} onChange={(e) => setGwForm({ ...gwForm, customHeadersJson: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-sm" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button type="button" onClick={() => handleTestGateway(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">
                Test Connection
              </button>
              <input
                type="tel"
                placeholder="Test mobile (077...)"
                value={testMobile}
                onChange={(e) => setTestMobile(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-sm"
              />
              <button type="button" onClick={() => handleTestGateway(true)} className="px-4 py-2 rounded border border-light-primary text-light-primary font-label text-label-md">
                Send Test SMS
              </button>
              {hasPermission('system:manage') && (
                <>
                  <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">
                    Save / Update Gateway
                  </button>
                  {overview.gateway && (
                    <button type="button" onClick={() => setDeleteGatewayOpen(true)} className="px-4 py-2 rounded border border-light-error text-light-error font-label text-label-md">
                      Delete Gateway
                    </button>
                  )}
                </>
              )}
            </div>
          </form>
        )}
      </div>

      <Modal open={tplOpen} onClose={() => setTplOpen(false)} title="Create SMS Template">
        <form onSubmit={handleCreateTemplate} className="flex flex-col gap-3">
          <input type="text" required placeholder="Template Name" value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          <select value={tplForm.language} onChange={(e) => setTplForm({ ...tplForm, language: e.target.value as 'en' | 'si' | 'ta' })} className="rounded border border-light-outline-variant px-3 py-2">
            <option value="en">English</option>
            <option value="si">Sinhala (සිංහල)</option>
            <option value="ta">Tamil (தமிழ்)</option>
          </select>
          <textarea rows={4} required placeholder="Message body (supports {NAME}, {ID}, {DATE})" value={tplForm.body} onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTplOpen(false)} className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">Cancel</button>
            <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">Save Template</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewTpl)} onClose={() => setViewTpl(null)} title={`SMS Template — ${viewTpl?.code}`}>
        {viewTpl && (
          <div className="flex flex-col gap-2 text-body-sm">
            <div><strong>Name:</strong> {viewTpl.name}</div>
            <div><strong>Language:</strong> {viewTpl.language.toUpperCase()} • <strong>Category:</strong> {viewTpl.category}</div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant">{viewTpl.body}</div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editTpl)} onClose={() => setEditTpl(null)} title={`Edit SMS Template — ${editTpl?.code}`}>
        {editTpl && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/api/sms/templates/${editTpl.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ name: editTpl.name, language: editTpl.language, body: editTpl.body }),
                });
                setEditTpl(null);
                notify('success', 'SMS template updated.');
                await load();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Update failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <input type="text" required value={editTpl.name} onChange={(e) => setEditTpl({ ...editTpl, name: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
            <select value={editTpl.language} onChange={(e) => setEditTpl({ ...editTpl, language: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2">
              <option value="en">English</option>
              <option value="si">Sinhala</option>
              <option value="ta">Tamil</option>
            </select>
            <textarea rows={4} required value={editTpl.body} onChange={(e) => setEditTpl({ ...editTpl, body: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2" />
            <EditFormFooter onCancel={() => setEditTpl(null)} saving={busy} />
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTpl)}
        onClose={() => setDeleteTpl(null)}
        title="Confirm Delete SMS Template"
        deleting={busy}
        details={deleteTpl ? [{ label: 'Code', value: deleteTpl.code }, { label: 'Name', value: deleteTpl.name }] : []}
        onConfirm={async () => {
          if (!deleteTpl) return;
          setBusy(true);
          try {
            await apiFetch(`/api/sms/templates/${deleteTpl.id}`, { method: 'DELETE' });
            notify('success', 'SMS template deleted.');
            setDeleteTpl(null);
            await load();
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDeleteModal
        open={deleteGatewayOpen}
        onClose={() => setDeleteGatewayOpen(false)}
        title="Confirm Delete SMS Gateway"
        deleting={busy}
        details={overview.gateway ? [{ label: 'Provider', value: overview.gateway.provider }, { label: 'Sender ID', value: overview.gateway.senderId }] : []}
        onConfirm={async () => {
          if (!overview.gateway) return;
          setBusy(true);
          try {
            await apiFetch(`/api/sms/gateways/${overview.gateway.id}`, { method: 'DELETE' });
            notify('success', 'SMS gateway deleted.');
            setDeleteGatewayOpen(false);
            await load();
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
