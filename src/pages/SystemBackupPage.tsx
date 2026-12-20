import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { ConfirmDeleteModal, CrudButtons, EditFormFooter, Modal } from '../components/ui';

interface SessionRow {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  workstation: string | null;
  createdAt: string;
  expiresAt: string;
}

export function SystemBackupPage() {
  const { user, hasPermission, notify } = useAuth();
  const { activePreset, presets, branding, setBranding } = useTheme();
  const [logoSizeInput, setLogoSizeInput] = useState(branding.logoSize);
  const [logoUploading, setLogoUploading] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropCircle, setCropCircle] = useState(false);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setLogoSizeInput(branding.logoSize);
  }, [branding.logoSize]);

  useEffect(() => {
    if (!cropSrc || !cropCanvasRef.current) return;
    const canvas = cropCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = canvas.width;
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      if (cropCircle) {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.clip();
      }
      const scale = Math.max(size / img.width, size / img.height) * cropZoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (size - drawW) / 2 + cropX;
      const dy = (size - drawH) / 2 + cropY;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    };
    img.src = cropSrc;
  }, [cropSrc, cropZoom, cropX, cropY, cropCircle]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState('');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [settings, setSettings] = useState({
    societyName: 'Nikaweriya Cooperative Society Ltd',
    societyAddress: 'Kurunegala Road, Nikaweriya',
    societyPhone: '037-2260190',
    defaultSharePriceLkr: '500',
    autoBackupEnabled: true,
    offlineLanMode: true,
  });

  type MasterKind = 'categories' | 'gn-divisions' | 'service-centers';
  interface MasterItem {
    id: string;
    code: string;
    name: string;
    description?: string | null;
    dsDivision?: string;
    district?: string;
    address?: string | null;
    phone?: string | null;
  }
  const [masterTab, setMasterTab] = useState<MasterKind>('categories');
  const [masterItems, setMasterItems] = useState<Record<MasterKind, MasterItem[]>>({
    categories: [],
    'gn-divisions': [],
    'service-centers': [],
  });
  const [viewMaster, setViewMaster] = useState<MasterItem | null>(null);
  const [editMaster, setEditMaster] = useState<{ kind: MasterKind; mode: 'add' | 'edit'; item: Partial<MasterItem> } | null>(null);
  const [deleteMaster, setDeleteMaster] = useState<{ kind: MasterKind; item: MasterItem } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMasterData = async () => {
    try {
      const [cats, gns, scs] = await Promise.all([
        apiFetch<{ items: MasterItem[] }>('/api/master-data/categories'),
        apiFetch<{ items: MasterItem[] }>('/api/master-data/gn-divisions'),
        apiFetch<{ items: MasterItem[] }>('/api/master-data/service-centers'),
      ]);
      setMasterItems({
        categories: cats.items,
        'gn-divisions': gns.items,
        'service-centers': scs.items,
      });
    } catch {
      // ignore
    }
  };

  const loadSessions = async () => {
    try {
      const [sessRes, bkRes] = await Promise.all([
        apiFetch<{ sessions: SessionRow[]; currentSessionId: string }>('/api/auth/sessions'),
        hasPermission('system:view')
          ? apiFetch<{ settings: typeof settings }>('/api/backups')
          : Promise.resolve(null),
      ]);
      setSessions(sessRes.sessions);
      setCurrentSessionId(sessRes.currentSessionId);
      if (bkRes?.settings) setSettings(bkRes.settings);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
    loadMasterData();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/backups/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      notify('success', 'Cooperative system settings saved.');
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const revokeSession = async (id: string) => {
    await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    notify('success', 'Session revoked.');
    await loadSessions();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) });
      setPwForm({ currentPassword: '', newPassword: '' });
      notify('success', 'Password updated.');
    } catch (err: unknown) {
      notify('error', err instanceof Error ? err.message : 'Password change failed');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-lg text-light-on-surface">System Settings, Sessions &amp; Backup</h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Manage your active sessions, theme presets, password security, database snapshots, and API documentation.
        </p>
      </div>

      {/* Color & Theme Settings Shortcut */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span
            className="w-8 h-8 rounded-lg border border-black/15 shrink-0"
            style={{ background: activePreset.gradient }}
          />
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface">
              Color &amp; Theme Settings ({presets.length} Themes)
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Currently Active: <strong>{activePreset.name}</strong> ({activePreset.category}) • 10 Gradient, 10 Solid &amp; Fiverr Inspired themes.
            </p>
          </div>
        </div>
        <Link to="/system/themes" className="btn-green px-4 py-2 rounded-lg text-sm font-semibold">
          Open Color &amp; Theme Settings →
        </Link>
      </section>

      {/* Site Logo Upload & Size Settings */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-5 flex flex-col gap-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface">Site Logo &amp; Size Settings</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Upload a custom cooperative logo (PNG, JPG, WEBP, SVG) and adjust its sidebar display size ({logoSizeInput}px).
            </p>
          </div>
          {hasPermission('system:manage') && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer btn-green px-4 py-2 rounded-lg text-sm font-semibold">
                {logoUploading ? 'Uploading...' : 'Upload & Crop Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  disabled={logoUploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setCropZoom(1);
                      setCropX(0);
                      setCropY(0);
                      setCropCircle(false);
                      setCropSrc(String(reader.result));
                    };
                    reader.readAsDataURL(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setCropZoom(1);
                  setCropX(0);
                  setCropY(0);
                  setCropCircle(false);
                  setCropSrc(branding.logoUrl);
                }}
                className="px-3.5 py-2 rounded-lg border border-light-outline-variant bg-white text-sm font-semibold hover:bg-light-surface-container-low"
              >
                Crop Current Logo
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiFetch<{ logoUrl: string; logoSize: number }>('/api/backups/branding', {
                      method: 'PUT',
                      body: JSON.stringify({ resetLogo: true, logoSize: 56 }),
                    });
                    setBranding({ logoUrl: res.logoUrl, logoSize: res.logoSize });
                    setLogoSizeInput(res.logoSize);
                    notify('success', 'Restored official cooperative emblem (56px).');
                  } catch (err: unknown) {
                    notify('error', err instanceof Error ? err.message : 'Reset failed');
                  }
                }}
                className="px-3.5 py-2 rounded-lg border border-light-outline-variant bg-white text-sm font-semibold hover:bg-light-surface-container-low"
              >
                Reset to Official Emblem
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center pt-2 border-t border-light-outline-variant">
          <div className="md:col-span-4 flex items-center gap-4">
            <div
              className="rounded-xl bg-white border border-light-outline-variant p-1.5 flex items-center justify-center shadow-sm shrink-0"
              style={{ width: logoSizeInput, height: logoSizeInput }}
            >
              <img src={branding.logoUrl} alt="Current Site Logo Preview" className="w-full h-full object-contain" />
            </div>
            <div className="text-xs text-light-on-surface-variant">
              <div className="font-semibold text-light-on-surface">Live Preview</div>
              <div className="font-mono">{logoSizeInput}px × {logoSizeInput}px</div>
            </div>
          </div>

          <div className="md:col-span-8 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-light-on-surface-variant mr-1">Presets:</span>
              {[
                { label: 'Small (44px)', val: 44 },
                { label: 'Medium (56px)', val: 56 },
                { label: 'Large (72px)', val: 72 },
                { label: 'XL (88px)', val: 88 },
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => setLogoSizeInput(p.val)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                    logoSizeInput === p.val
                      ? 'bg-light-primary text-white border-light-primary'
                      : 'bg-white border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="range"
                aria-label="Site Logo Size"
                min={36}
                max={112}
                value={logoSizeInput}
                onChange={(e) => setLogoSizeInput(Number(e.target.value))}
                className="flex-1 min-w-[180px]"
              />
              {hasPermission('system:manage') && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiFetch<{ logoUrl: string; logoSize: number }>('/api/backups/branding', {
                        method: 'PUT',
                        body: JSON.stringify({ logoSize: logoSizeInput }),
                      });
                      setBranding({ logoUrl: res.logoUrl, logoSize: res.logoSize });
                      notify('success', `Site logo size saved (${res.logoSize}px).`);
                    } catch (err: unknown) {
                      notify('error', err instanceof Error ? err.message : 'Failed to save logo size');
                    }
                  }}
                  className="btn-green px-4 py-1.5 rounded-lg text-xs font-semibold"
                >
                  Save Logo Size
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Change Password */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
          <h2 className="font-headline text-title-md">Account Security ({user?.username})</h2>
          <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
            <input
              type="password"
              required
              placeholder="Current Password"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="rounded border border-light-outline-variant px-3 py-2"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New Password (min 8 chars)"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className="rounded border border-light-outline-variant px-3 py-2"
            />
            <button type="submit" className="btn-green self-start px-4 py-2 rounded font-label text-label-md">
              Update Password
            </button>
          </form>
        </section>

        {/* Backup & API Docs */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
          <h2 className="font-headline text-title-md">Database Backup &amp; API Reference</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Download a consistent database backup snapshot or inspect the live OpenAPI 3.0 endpoint specification.
          </p>
          <div className="flex flex-wrap gap-3">
            {hasPermission('system:view') && (
              <Link
                to="/backups"
                className="btn-green inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-md"
              >
                <span className="material-symbols-outlined text-title-md">backup</span>
                Open Backup &amp; Restore Center
              </Link>
            )}
            <a
              href="/api/docs.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-title-md">api</span>
              OpenAPI Specification JSON
            </a>
          </div>
        </section>
      </div>

      {/* Institutional Configuration */}
      {hasPermission('system:manage') && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
          <h2 className="font-headline text-title-md">Institutional &amp; 4-Computer Offline LAN Settings</h2>
          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Society Name</span>
              <input type="text" value={settings.societyName} onChange={(e) => setSettings({ ...settings, societyName: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 text-body-sm" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Head Office Address</span>
              <input type="text" value={settings.societyAddress} onChange={(e) => setSettings({ ...settings, societyAddress: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 text-body-sm" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Telephone</span>
              <input type="text" value={settings.societyPhone} onChange={(e) => setSettings({ ...settings, societyPhone: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 text-body-sm font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Default Share Unit (LKR)</span>
              <input type="text" value={settings.defaultSharePriceLkr} onChange={(e) => setSettings({ ...settings, defaultSharePriceLkr: e.target.value })} className="rounded border border-light-outline-variant px-3 py-2 text-body-sm font-mono" />
            </label>
            <label className="inline-flex items-center gap-2 text-body-sm">
              <input type="checkbox" checked={settings.autoBackupEnabled} onChange={(e) => setSettings({ ...settings, autoBackupEnabled: e.target.checked })} className="rounded text-light-primary" />
              <span>Automatic Daily Backup</span>
            </label>
            <label className="inline-flex items-center gap-2 text-body-sm">
              <input type="checkbox" checked={settings.offlineLanMode} onChange={(e) => setSettings({ ...settings, offlineLanMode: e.target.checked })} className="rounded text-light-primary" />
              <span>4-Computer Centralized LAN Mode</span>
            </label>
            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/backups/settings/societyName', { method: 'DELETE' });
                  notify('info', 'Reset Society Name setting to institutional default.');
                  loadSessions();
                }}
                className="px-3.5 py-2 rounded border border-light-error text-light-error font-label text-label-sm"
              >
                Reset Default
              </button>
              <button type="submit" className="btn-green px-4 py-2 rounded font-label text-label-md">
                UPDATE SETTINGS
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Master Data CRUD: Member Categories, GN Divisions, Service Centers */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-3">
          <div>
            <h2 className="font-headline text-title-md">Master Data Management (Categories, GN Divisions &amp; Service Centers)</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">Complete View, Edit, Update, and Delete access for cooperative reference lists.</p>
          </div>
          {hasPermission('system:manage') && (
            <button
              type="button"
              onClick={() => setEditMaster({ kind: masterTab, mode: 'add', item: { code: '', name: '' } })}
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md"
            >
              + Add Record
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {([
            ['categories', 'Member Categories'],
            ['gn-divisions', 'GN Divisions'],
            ['service-centers', 'Service Centers'],
          ] as Array<[MasterKind, string]>).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMasterTab(k)}
              className={`px-3.5 py-1.5 rounded font-label text-label-sm ${masterTab === k ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface'}`}
            >
              {lbl} ({masterItems[k].length})
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-4 py-2.5 font-label text-label-md">Code</th>
                <th className="px-4 py-2.5 font-label text-label-md">Name</th>
                <th className="px-4 py-2.5 font-label text-label-md hidden md:table-cell">Details</th>
                <th className="px-4 py-2.5 font-label text-label-md text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {masterItems[masterTab].map((m) => (
                <tr key={m.id} className="hover:bg-light-surface-container-low">
                  <td className="px-4 py-2.5 font-mono text-mono-md">{m.code}</td>
                  <td className="px-4 py-2.5 font-label text-label-md">{m.name}</td>
                  <td className="px-4 py-2.5 text-body-sm text-light-on-surface-variant hidden md:table-cell">
                    {m.description || m.dsDivision || m.address || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <CrudButtons
                      compact
                      canEdit={hasPermission('system:manage')}
                      canDelete={hasPermission('system:manage')}
                      onView={() => setViewMaster(m)}
                      onEdit={() => setEditMaster({ kind: masterTab, mode: 'edit', item: { ...m } })}
                      onDelete={() => setDeleteMaster({ kind: masterTab, item: m })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Sessions */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-3">
        <h2 className="font-headline text-title-md">Active Authenticated Sessions</h2>
        <div className="divide-y divide-light-outline-variant">
          {sessions.map((s) => (
            <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-label text-label-md">
                  {s.workstation || 'Web Session'} {s.id === currentSessionId && <span className="text-success">(Current)</span>}
                </div>
                <div className="font-mono text-body-sm text-light-on-surface-variant">
                  IP: {s.ipAddress} • Created: {new Date(s.createdAt).toLocaleString()}
                </div>
              </div>
              {s.id !== currentSessionId && (
                <button
                  type="button"
                  onClick={() => revokeSession(s.id)}
                  className="px-3 py-1.5 rounded border border-light-error text-light-error font-label text-label-sm"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <Modal open={Boolean(viewMaster)} onClose={() => setViewMaster(null)} title={`Record Details — ${viewMaster?.code}`}>
        {viewMaster && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Code</dt><dd className="font-mono">{viewMaster.code}</dd></div>
            <div><dt className="font-label text-label-sm text-light-on-surface-variant">Name</dt><dd>{viewMaster.name}</dd></div>
            <div className="sm:col-span-2"><dt className="font-label text-label-sm text-light-on-surface-variant">Details</dt><dd>{viewMaster.description || viewMaster.address || viewMaster.dsDivision || '—'}</dd></div>
          </dl>
        )}
      </Modal>

      <Modal open={Boolean(editMaster)} onClose={() => setEditMaster(null)} title={editMaster?.mode === 'edit' ? 'Edit Master Data Record' : 'Add Master Data Record'}>
        {editMaster && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                if (editMaster.mode === 'add') {
                  await apiFetch(`/api/master-data/${editMaster.kind}`, {
                    method: 'POST',
                    body: JSON.stringify(editMaster.item),
                  });
                  notify('success', 'Master data record created.');
                } else {
                  await apiFetch(`/api/master-data/${editMaster.kind}/${editMaster.item.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify(editMaster.item),
                  });
                  notify('success', 'Master data record updated.');
                }
                setEditMaster(null);
                await loadMasterData();
              } catch (err: unknown) {
                notify('error', err instanceof Error ? err.message : 'Save failed');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Code *</span><input type="text" required value={editMaster.item.code || ''} onChange={(e) => setEditMaster({ ...editMaster, item: { ...editMaster.item, code: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2 font-mono" /></label>
            <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Name *</span><input type="text" required value={editMaster.item.name || ''} onChange={(e) => setEditMaster({ ...editMaster, item: { ...editMaster.item, name: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            {editMaster.kind === 'categories' && (
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Description</span><input type="text" value={editMaster.item.description || ''} onChange={(e) => setEditMaster({ ...editMaster, item: { ...editMaster.item, description: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            )}
            {editMaster.kind === 'service-centers' && (
              <label className="flex flex-col gap-1"><span className="font-label text-label-sm">Address</span><input type="text" value={editMaster.item.address || ''} onChange={(e) => setEditMaster({ ...editMaster, item: { ...editMaster.item, address: e.target.value } })} className="rounded border border-light-outline-variant px-3 py-2" /></label>
            )}
            <EditFormFooter onCancel={() => setEditMaster(null)} saving={busy} updateLabel={editMaster.mode === 'edit' ? 'UPDATE' : 'SAVE'} />
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteMaster)}
        onClose={() => setDeleteMaster(null)}
        title="Confirm Delete Master Data Record"
        deleting={busy}
        details={deleteMaster ? [{ label: 'Code', value: deleteMaster.item.code }, { label: 'Name', value: deleteMaster.item.name }] : []}
        onConfirm={async () => {
          if (!deleteMaster) return;
          setBusy(true);
          try {
            await apiFetch(`/api/master-data/${deleteMaster.kind}/${deleteMaster.item.id}`, { method: 'DELETE' });
            notify('success', `Deleted ${deleteMaster.item.name}.`);
            setDeleteMaster(null);
            await loadMasterData();
          } finally {
            setBusy(false);
          }
        }}
      />

      {/* Interactive Site Logo Crop & Resize Modal */}
      <Modal open={Boolean(cropSrc)} onClose={() => setCropSrc(null)} title="Crop & Resize Site Logo" maxWidth="max-w-lg">
        <div className="flex flex-col gap-4">
          <div className="flex justify-center bg-light-surface-container-low border border-light-outline-variant rounded-xl p-4">
            <canvas
              ref={cropCanvasRef}
              width={240}
              height={240}
              className={`bg-white border border-light-outline-variant shadow-sm ${cropCircle ? 'rounded-full' : 'rounded-xl'}`}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Crop Shape</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCropCircle(false)}
                  className={`px-3 py-1 rounded border font-semibold ${!cropCircle ? 'bg-light-primary text-white border-light-primary' : 'bg-white border-light-outline-variant'}`}
                >
                  Square
                </button>
                <button
                  type="button"
                  onClick={() => setCropCircle(true)}
                  className={`px-3 py-1 rounded border font-semibold ${cropCircle ? 'bg-light-primary text-white border-light-primary' : 'bg-white border-light-outline-variant'}`}
                >
                  Circle
                </button>
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Zoom ({cropZoom.toFixed(2)}x)</span>
              <input type="range" min={0.5} max={3} step={0.05} value={cropZoom} onChange={(e) => setCropZoom(Number(e.target.value))} />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Horizontal Offset ({cropX}px)</span>
              <input type="range" min={-120} max={120} value={cropX} onChange={(e) => setCropX(Number(e.target.value))} />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">Vertical Offset ({cropY}px)</span>
              <input type="range" min={-120} max={120} value={cropY} onChange={(e) => setCropY(Number(e.target.value))} />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
            <button type="button" onClick={() => setCropSrc(null)} className="px-4 py-2 rounded-lg border border-light-outline-variant text-xs font-semibold">
              Cancel
            </button>
            <button
              type="button"
              disabled={logoUploading}
              onClick={() => {
                const canvas = cropCanvasRef.current;
                if (!canvas) return;
                setLogoUploading(true);
                canvas.toBlob(async (blob) => {
                  if (!blob) {
                    setLogoUploading(false);
                    return;
                  }
                  try {
                    const fd = new FormData();
                    fd.append('logo', blob, 'cropped-site-logo.png');
                    const res = await apiFetch<{ logoUrl: string }>('/api/backups/branding/logo', {
                      method: 'POST',
                      body: fd,
                    });
                    setBranding({ ...branding, logoUrl: res.logoUrl });
                    setCropSrc(null);
                    notify('success', 'Cropped site logo uploaded and applied globally.');
                  } catch (err: unknown) {
                    notify('error', err instanceof Error ? err.message : 'Logo upload failed');
                  } finally {
                    setLogoUploading(false);
                  }
                }, 'image/png');
              }}
              className="btn-green px-4 py-2 rounded-lg text-xs font-semibold"
            >
              {logoUploading ? 'Uploading...' : 'Crop & Upload Logo'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
