import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Palette, CheckCircle2, Eye, ShieldAlert } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { ThemeCategory, useTheme } from '../lib/theme';

export function ThemeSettingsPage() {
  const { hasPermission, notify } = useAuth();
  const { theme, previewTheme, effectiveTheme, activePreset, presets, customConfig, setCustomConfig, setPreviewTheme, applyTheme } = useTheme();
  const [draftCustom, setDraftCustom] = useState(customConfig);
  const [activeTab, setActiveTab] = useState<ThemeCategory>('gradient');
  const [savingId, setSavingId] = useState<string | null>(null);

  const canManage = hasPermission('system:manage');

  const gradientThemes = presets.filter((p) => p.category === 'gradient');
  const solidThemes = presets.filter((p) => p.category === 'solid');
  const specialThemes = presets.filter((p) => p.category === 'special');

  const visibleThemes =
    activeTab === 'gradient' ? gradientThemes : activeTab === 'solid' ? solidThemes : specialThemes;

  const savedPreset = theme === 'custom' ? activePreset : presets.find((p) => p.id === theme) || presets[0];

  const handleApply = async (id: string, name: string) => {
    if (!canManage) {
      notify('error', 'Only authorized administrators can change the global system theme.');
      return;
    }
    setSavingId(id);
    try {
      await applyTheme(id, true);
      notify('success', `"${name}" applied globally across all workstations.`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="bg-white border border-light-outline-variant rounded-xl p-5 flex flex-col gap-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-light-on-surface-variant">
              <Link to="/system" className="hover:underline">System Settings</Link>
              <span>/</span>
              <span className="font-semibold text-light-primary">Color &amp; Theme Settings</span>
            </nav>
            <h1 className="font-headline text-2xl font-bold text-light-on-surface flex items-center gap-2.5">
              <Palette className="w-6 h-6 text-light-primary" />
              <span>Color &amp; Theme Settings</span>
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              Customize the complete visual appearance of the Nikaweratiya Coop Management System.
            </p>
          </div>

          <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low px-4 py-2.5 flex items-center gap-3">
            <span
              className="w-4 h-4 rounded-full border border-black/15 shrink-0"
              style={{ background: savedPreset.gradient }}
            />
            <div className="text-xs">
              <div className="text-light-on-surface-variant">Currently Active Theme</div>
              <div className="font-bold text-light-on-surface">{savedPreset.name}</div>
            </div>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-light-outline-variant">
          <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
            <div className="text-xs text-light-on-surface-variant">Total Themes</div>
            <div className="text-xl font-bold text-light-on-surface tabular-nums">{presets.length}</div>
          </div>
          <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
            <div className="text-xs text-light-on-surface-variant">Gradient Themes</div>
            <div className="text-xl font-bold text-light-on-surface tabular-nums">{gradientThemes.length}</div>
          </div>
          <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
            <div className="text-xs text-light-on-surface-variant">Solid Themes</div>
            <div className="text-xl font-bold text-light-on-surface tabular-nums">{solidThemes.length}</div>
          </div>
          <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
            <div className="text-xs text-light-on-surface-variant">Special Themes</div>
            <div className="text-xl font-bold text-light-on-surface tabular-nums">{specialThemes.length}</div>
          </div>
        </div>
      </div>

      {/* Custom Theme Color Builder */}
      <section className="bg-white border border-light-outline-variant rounded-xl p-5 flex flex-col gap-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface">Custom Theme Color Builder</h2>
            <p className="text-xs text-light-on-surface-variant">
              Create your own institutional color combination and apply it globally across all workstations.
            </p>
          </div>
          {theme === 'custom' && (
            <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container text-xs font-bold">
              Custom Theme Active ✓
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface-variant">Primary Brand Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Custom Primary Color"
                value={draftCustom.primaryColor}
                onChange={(e) => setDraftCustom({ ...draftCustom, primaryColor: e.target.value })}
                className="w-10 h-9 rounded border border-light-outline-variant cursor-pointer p-0.5 bg-white"
              />
              <input
                type="text"
                value={draftCustom.primaryColor}
                onChange={(e) => setDraftCustom({ ...draftCustom, primaryColor: e.target.value })}
                className="flex-1 rounded border border-light-outline-variant px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface-variant">Secondary / Gradient End</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Custom Secondary Color"
                value={draftCustom.secondaryColor}
                onChange={(e) => setDraftCustom({ ...draftCustom, secondaryColor: e.target.value })}
                className="w-10 h-9 rounded border border-light-outline-variant cursor-pointer p-0.5 bg-white"
              />
              <input
                type="text"
                value={draftCustom.secondaryColor}
                onChange={(e) => setDraftCustom({ ...draftCustom, secondaryColor: e.target.value })}
                className="flex-1 rounded border border-light-outline-variant px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface-variant">Action Button Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Custom Action Color"
                value={draftCustom.actionColor}
                onChange={(e) => setDraftCustom({ ...draftCustom, actionColor: e.target.value })}
                className="w-10 h-9 rounded border border-light-outline-variant cursor-pointer p-0.5 bg-white"
              />
              <input
                type="text"
                value={draftCustom.actionColor}
                onChange={(e) => setDraftCustom({ ...draftCustom, actionColor: e.target.value })}
                className="flex-1 rounded border border-light-outline-variant px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface-variant">Sidebar Style</span>
            <select
              aria-label="Custom Sidebar Mode"
              value={draftCustom.sidebarMode}
              onChange={(e) =>
                setDraftCustom({ ...draftCustom, sidebarMode: e.target.value as 'gradient' | 'solid' | 'light' })
              }
              className="rounded border border-light-outline-variant bg-white px-3 py-2 text-sm"
            >
              <option value="gradient">Gradient Sidebar</option>
              <option value="solid">Solid Color Sidebar</option>
              <option value="light">White Light Sidebar</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-light-outline-variant">
          <button
            type="button"
            onClick={() => {
              setCustomConfig(draftCustom);
              setPreviewTheme('custom');
            }}
            className="px-4 py-2 rounded-lg border border-light-outline-variant bg-white text-xs font-semibold hover:bg-light-surface-container-low"
          >
            Preview Custom Theme
          </button>
          <button
            type="button"
            disabled={!canManage || savingId === 'custom'}
            onClick={async () => {
              if (!canManage) return;
              setSavingId('custom');
              try {
                await applyTheme('custom', true, draftCustom);
                notify('success', 'Custom brand theme applied globally.');
              } finally {
                setSavingId(null);
              }
            }}
            className="btn-green px-4 py-2 rounded-lg text-xs font-semibold"
          >
            {savingId === 'custom' ? 'Applying...' : 'Apply Custom Theme'}
          </button>
        </div>
      </section>

      {!canManage && (
        <div className="rounded-xl bg-warning-container border border-soft-gold px-4 py-3 flex items-center gap-2.5 text-sm text-[#242424]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>View-only mode: Only authorized administrators can apply global system theme changes.</span>
        </div>
      )}

      {previewTheme && (
        <div className="rounded-xl bg-warning-container border border-soft-gold px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="text-sm font-semibold text-[#242424]">
            Live Preview Active: <strong>{activePreset.name}</strong> ({activePreset.category})
          </div>
          <div className="flex items-center gap-2">
            {canManage && (
              <button
                type="button"
                onClick={() => handleApply(activePreset.id, activePreset.name)}
                className="btn-green px-3.5 py-1.5 rounded-lg text-xs font-semibold"
              >
                Apply Theme Globally
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewTheme(null)}
              className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-xs font-semibold"
            >
              Cancel Preview
            </button>
          </div>
        </div>
      )}

      {/* Category Tabs */}
      <div className="bg-white border border-light-outline-variant rounded-xl p-2 flex flex-wrap gap-2 shadow-sm">
        {[
          { id: 'gradient' as const, label: `Gradient Themes (${gradientThemes.length})` },
          { id: 'solid' as const, label: `Solid Themes (${solidThemes.length})` },
          { id: 'special' as const, label: `Special Themes (${specialThemes.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === t.id
                ? 'bg-light-primary text-white shadow-sm'
                : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 21-Theme Responsive Card Grid */}
      <section aria-label="Theme Presets Grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {visibleThemes.map((preset) => {
          const isApplied = theme === preset.id;
          const isPreviewing = effectiveTheme === preset.id;
          return (
            <article
              key={preset.id}
              data-theme-card={preset.id}
              className={`bg-white rounded-xl border-2 p-4 flex flex-col gap-3 transition-all shadow-sm ${
                isApplied
                  ? 'border-action-green ring-1 ring-action-green/30'
                  : isPreviewing
                  ? 'border-soft-gold'
                  : 'border-light-outline-variant'
              }`}
            >
              {/* Visual Theme Preview */}
              <div
                className="h-24 rounded-lg border border-light-outline-variant overflow-hidden flex"
                style={{ backgroundColor: preset.surfaceColor }}
              >
                <div
                  className="w-16 h-full p-2 flex flex-col gap-1.5 border-r border-black/10"
                  style={{ background: preset.sidebarBg }}
                >
                  <div className="w-5 h-5 rounded bg-white border border-black/10" />
                  <div
                    className="h-2 rounded w-full"
                    style={{
                      backgroundColor: preset.isLightSidebar ? '#E8F8F0' : 'rgba(255,255,255,0.28)',
                      borderLeft: `3px solid ${preset.accentColor}`,
                    }}
                  />
                  <div
                    className="h-2 rounded w-3/4"
                    style={{ backgroundColor: preset.isLightSidebar ? '#E4E5E7' : 'rgba(255,255,255,0.18)' }}
                  />
                </div>
                <div className="flex-1 p-2.5 flex flex-col justify-between">
                  <div className="h-3 rounded bg-white border border-black/5 w-full" />
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-7 rounded bg-white border border-black/5 flex-1" />
                    <div
                      className="h-7 px-2.5 rounded text-[10px] font-bold text-white flex items-center"
                      style={{ background: preset.gradient }}
                    >
                      Save
                    </div>
                  </div>
                </div>
              </div>

              {/* Theme Info & Swatches */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-headline text-title-md text-light-on-surface">{preset.name}</h2>
                    {isApplied && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-light-on-surface-variant mt-0.5">{preset.subtitle}</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-light-surface-container-low border border-light-outline-variant text-[11px] font-semibold uppercase shrink-0">
                  {preset.category}
                </span>
              </div>

              {/* Color Swatches */}
              <div className="flex items-center gap-3 text-[11px] font-mono text-light-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full border border-black/15" style={{ backgroundColor: preset.primaryColor }} />
                  {preset.primaryColor}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full border border-black/15" style={{ backgroundColor: preset.secondaryColor }} />
                  {preset.secondaryColor}
                </span>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1 mt-auto">
                <button
                  type="button"
                  onClick={() => setPreviewTheme(preset.id)}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  disabled={!canManage || savingId === preset.id}
                  onClick={() => handleApply(preset.id, preset.name)}
                  className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    isApplied
                      ? 'bg-success-container text-on-success-container border border-action-green-border'
                      : 'btn-green'
                  }`}
                >
                  {savingId === preset.id ? 'Applying...' : isApplied ? 'Applied ✓' : 'Apply Theme'}
                </button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
