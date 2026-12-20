import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from './api';

export type ThemeCategory = 'gradient' | 'solid' | 'special';

export interface ThemePreset {
  id: string;
  name: string;
  category: ThemeCategory;
  subtitle: string;
  primaryColor: string;
  secondaryColor: string;
  darkColor: string;
  lightColor: string;
  surfaceColor: string;
  accentColor: string;
  sidebarBg: string;
  gradient: string;
  isLightSidebar?: boolean;
}

export const THEME_PRESETS: ThemePreset[] = [
  // =========================================================================
  // TAB 1 — GRADIENT THEMES (10)
  // =========================================================================
  {
    id: 'gradient-royal-red',
    name: 'Royal Red',
    category: 'gradient',
    subtitle: 'Official Red Gradient + Green Action System',
    primaryColor: '#CC0000',
    secondaryColor: '#16A34A',
    darkColor: '#800000',
    lightColor: '#FFF1F1',
    surfaceColor: '#F8F9FB',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #CC0000 0%, #990000 55%, #800000 100%)',
    gradient: 'linear-gradient(135deg, #CC0000 0%, #990000 100%)',
  },
  {
    id: 'gradient-ocean-blue',
    name: 'Ocean Blue',
    category: 'gradient',
    subtitle: 'Deep Ocean Gradient + Green Action System',
    primaryColor: '#0284C7',
    secondaryColor: '#0369A1',
    darkColor: '#0C4A6E',
    lightColor: '#E0F2FE',
    surfaceColor: '#F8FAFC',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #0284C7 0%, #0369A1 55%, #0C4A6E 100%)',
    gradient: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)',
  },
  {
    id: 'gradient-emerald-green',
    name: 'Emerald Green',
    category: 'gradient',
    subtitle: 'Rich Emerald Gradient + Clean White Cards',
    primaryColor: '#10B981',
    secondaryColor: '#059669',
    darkColor: '#065F46',
    lightColor: '#D1FAE5',
    surfaceColor: '#F7FAF9',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #10B981 0%, #059669 55%, #065F46 100%)',
    gradient: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
  },
  {
    id: 'gradient-royal-purple',
    name: 'Royal Purple',
    category: 'gradient',
    subtitle: 'Imperial Violet Gradient + Crisp Light Surface',
    primaryColor: '#7C3AED',
    secondaryColor: '#5B21B6',
    darkColor: '#4C1D95',
    lightColor: '#EDE9FE',
    surfaceColor: '#F9F8FC',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #7C3AED 0%, #5B21B6 55%, #4C1D95 100%)',
    gradient: 'linear-gradient(135deg, #7C3AED 0%, #5B21B6 100%)',
  },
  {
    id: 'gradient-sunset-orange',
    name: 'Sunset Orange',
    category: 'gradient',
    subtitle: 'Warm Sunset Gradient + High-Contrast Text',
    primaryColor: '#EA580C',
    secondaryColor: '#C2410C',
    darkColor: '#9A3412',
    lightColor: '#FFEDD5',
    surfaceColor: '#FBF9F7',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #EA580C 0%, #C2410C 55%, #9A3412 100%)',
    gradient: 'linear-gradient(135deg, #EA580C 0%, #C2410C 100%)',
  },
  {
    id: 'gradient-rose-pink',
    name: 'Rose Pink',
    category: 'gradient',
    subtitle: 'Institutional Rose Gradient + Soft Surface',
    primaryColor: '#E11D48',
    secondaryColor: '#BE123C',
    darkColor: '#881337',
    lightColor: '#FFE4E6',
    surfaceColor: '#FBF8F9',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #E11D48 0%, #BE123C 55%, #881337 100%)',
    gradient: 'linear-gradient(135deg, #E11D48 0%, #BE123C 100%)',
  },
  {
    id: 'gradient-teal-aqua',
    name: 'Teal Aqua',
    category: 'gradient',
    subtitle: 'Fresh Teal Gradient + Balanced Neutral Cards',
    primaryColor: '#0D9488',
    secondaryColor: '#0F766E',
    darkColor: '#115E59',
    lightColor: '#CCFBF1',
    surfaceColor: '#F7FAFA',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #0D9488 0%, #0F766E 55%, #115E59 100%)',
    gradient: 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)',
  },
  {
    id: 'gradient-midnight-navy',
    name: 'Midnight Navy',
    category: 'gradient',
    subtitle: 'Executive Navy Gradient + Gold Highlights',
    primaryColor: '#1E3A8A',
    secondaryColor: '#1E40AF',
    darkColor: '#0F172A',
    lightColor: '#DBEAFE',
    surfaceColor: '#F8FAFC',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #1E40AF 0%, #1E3A8A 55%, #0F172A 100%)',
    gradient: 'linear-gradient(135deg, #1E40AF 0%, #1E3A8A 100%)',
  },
  {
    id: 'gradient-golden-amber',
    name: 'Golden Amber',
    category: 'gradient',
    subtitle: 'Institutional Amber Gradient + Warm Neutrals',
    primaryColor: '#D97706',
    secondaryColor: '#B45309',
    darkColor: '#78350F',
    lightColor: '#FEF3C7',
    surfaceColor: '#FBF9F5',
    accentColor: '#FFFFFF',
    sidebarBg: 'linear-gradient(180deg, #D97706 0%, #B45309 55%, #78350F 100%)',
    gradient: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
  },
  {
    id: 'gradient-modern-cyan',
    name: 'Modern Cyan',
    category: 'gradient',
    subtitle: 'Modern Cyan Gradient + Clean Light Workspace',
    primaryColor: '#0891B2',
    secondaryColor: '#0E7490',
    darkColor: '#155E75',
    lightColor: '#CFFAFE',
    surfaceColor: '#F7FAFB',
    accentColor: '#FFD400',
    sidebarBg: 'linear-gradient(180deg, #06B6D4 0%, #0891B2 55%, #155E75 100%)',
    gradient: 'linear-gradient(135deg, #06B6D4 0%, #0E7490 100%)',
  },

  // =========================================================================
  // TAB 2 — SOLID THEMES (10)
  // =========================================================================
  {
    id: 'solid-classic-red',
    name: 'Classic Red',
    category: 'solid',
    subtitle: 'Solid Cooperative Red + Green Actions',
    primaryColor: '#CC0000',
    secondaryColor: '#16A34A',
    darkColor: '#990000',
    lightColor: '#FFF1F1',
    surfaceColor: '#F8F9FB',
    accentColor: '#FFD400',
    sidebarBg: '#CC0000',
    gradient: '#CC0000',
  },
  {
    id: 'solid-ocean-blue',
    name: 'Ocean Blue',
    category: 'solid',
    subtitle: 'Solid Ocean Blue + Clean White Cards',
    primaryColor: '#0284C7',
    secondaryColor: '#0369A1',
    darkColor: '#075985',
    lightColor: '#E0F2FE',
    surfaceColor: '#F8FAFC',
    accentColor: '#FFD400',
    sidebarBg: '#0284C7',
    gradient: '#0284C7',
  },
  {
    id: 'solid-emerald-green',
    name: 'Emerald Green',
    category: 'solid',
    subtitle: 'Solid Emerald Green + Crisp Surface',
    primaryColor: '#16A34A',
    secondaryColor: '#15803D',
    darkColor: '#166534',
    lightColor: '#DCFCE7',
    surfaceColor: '#F7FAF8',
    accentColor: '#FFD400',
    sidebarBg: '#16A34A',
    gradient: '#16A34A',
  },
  {
    id: 'solid-royal-purple',
    name: 'Royal Purple',
    category: 'solid',
    subtitle: 'Solid Royal Purple + Light Grey Background',
    primaryColor: '#7C3AED',
    secondaryColor: '#6D28D9',
    darkColor: '#5B21B6',
    lightColor: '#EDE9FE',
    surfaceColor: '#F9F8FC',
    accentColor: '#FFD400',
    sidebarBg: '#7C3AED',
    gradient: '#7C3AED',
  },
  {
    id: 'solid-orange',
    name: 'Orange',
    category: 'solid',
    subtitle: 'Solid Institutional Orange + Clean Cards',
    primaryColor: '#EA580C',
    secondaryColor: '#C2410C',
    darkColor: '#9A3412',
    lightColor: '#FFEDD5',
    surfaceColor: '#FBF9F7',
    accentColor: '#FFD400',
    sidebarBg: '#EA580C',
    gradient: '#EA580C',
  },
  {
    id: 'solid-rose-pink',
    name: 'Rose Pink',
    category: 'solid',
    subtitle: 'Solid Rose Pink + Soft Neutral Surface',
    primaryColor: '#E11D48',
    secondaryColor: '#BE123C',
    darkColor: '#9F1239',
    lightColor: '#FFE4E6',
    surfaceColor: '#FBF8F9',
    accentColor: '#FFD400',
    sidebarBg: '#E11D48',
    gradient: '#E11D48',
  },
  {
    id: 'solid-teal',
    name: 'Teal',
    category: 'solid',
    subtitle: 'Solid Teal + Clean Institutional Layout',
    primaryColor: '#0D9488',
    secondaryColor: '#0F766E',
    darkColor: '#115E59',
    lightColor: '#CCFBF1',
    surfaceColor: '#F7FAFA',
    accentColor: '#FFD400',
    sidebarBg: '#0D9488',
    gradient: '#0D9488',
  },
  {
    id: 'solid-navy',
    name: 'Navy',
    category: 'solid',
    subtitle: 'Solid Executive Navy + Gold Accents',
    primaryColor: '#1E3A8A',
    secondaryColor: '#1E40AF',
    darkColor: '#172554',
    lightColor: '#DBEAFE',
    surfaceColor: '#F8FAFC',
    accentColor: '#FFD400',
    sidebarBg: '#1E3A8A',
    gradient: '#1E3A8A',
  },
  {
    id: 'solid-golden-amber',
    name: 'Golden Amber',
    category: 'solid',
    subtitle: 'Solid Golden Amber + Warm Light Surface',
    primaryColor: '#D97706',
    secondaryColor: '#B45309',
    darkColor: '#92400E',
    lightColor: '#FEF3C7',
    surfaceColor: '#FBF9F5',
    accentColor: '#FFFFFF',
    sidebarBg: '#D97706',
    gradient: '#D97706',
  },
  {
    id: 'solid-modern-cyan',
    name: 'Modern Cyan',
    category: 'solid',
    subtitle: 'Solid Modern Cyan + Crisp White Cards',
    primaryColor: '#0891B2',
    secondaryColor: '#0E7490',
    darkColor: '#155E75',
    lightColor: '#CFFAFE',
    surfaceColor: '#F7FAFB',
    accentColor: '#FFD400',
    sidebarBg: '#0891B2',
    gradient: '#0891B2',
  },

  // =========================================================================
  // TAB 3 — SPECIAL THEMES (4)
  // =========================================================================
  {
    id: 'fiverr-green',
    name: 'Fiverr Inspired — Professional Green',
    category: 'special',
    subtitle: 'White Sidebar + #1DBF73 Marketplace Green Accents',
    primaryColor: '#1DBF73',
    secondaryColor: '#188A5A',
    darkColor: '#0F5138',
    lightColor: '#E8F8F0',
    surfaceColor: '#F7F9F8',
    accentColor: '#1DBF73',
    sidebarBg: '#FFFFFF',
    gradient: '#1DBF73',
    isLightSidebar: true,
  },
  {
    id: 'youtube-red',
    name: 'YouTube Inspired — Studio Red',
    category: 'special',
    subtitle: 'Clean White Sidebar + #FF0000 YouTube Studio Accents',
    primaryColor: '#FF0000',
    secondaryColor: '#CC0000',
    darkColor: '#990000',
    lightColor: '#FEE2E2',
    surfaceColor: '#F9F9F9',
    accentColor: '#282828',
    sidebarBg: '#FFFFFF',
    gradient: '#FF0000',
    isLightSidebar: true,
  },
  {
    id: 'facebook-blue',
    name: 'Facebook Inspired — Social Blue',
    category: 'special',
    subtitle: 'Clean White Sidebar + #1877F2 Classic Blue Accents',
    primaryColor: '#1877F2',
    secondaryColor: '#1460C4',
    darkColor: '#0D47A1',
    lightColor: '#E7F3FF',
    surfaceColor: '#F0F2F5',
    accentColor: '#1877F2',
    sidebarBg: '#FFFFFF',
    gradient: '#1877F2',
    isLightSidebar: true,
  },
  {
    id: 'instagram-brand',
    name: 'Instagram Inspired — Creator Rose',
    category: 'special',
    subtitle: 'Clean White Sidebar + #E1306C Instagram Gradient Accents',
    primaryColor: '#E1306C',
    secondaryColor: '#C13584',
    darkColor: '#833AB4',
    lightColor: '#FCE7F3',
    surfaceColor: '#FAFAFA',
    accentColor: '#F77737',
    sidebarBg: '#FFFFFF',
    gradient: 'linear-gradient(135deg, #833AB4 0%, #E1306C 55%, #F77737 100%)',
    isLightSidebar: true,
  },
];

function applyCssVariables(preset: ThemePreset) {
  const root = document.documentElement;
  root.setAttribute('data-theme', preset.id);
  root.setAttribute('data-theme-category', preset.category);
  root.style.setProperty('--theme-primary', preset.primaryColor);
  root.style.setProperty('--theme-secondary', preset.secondaryColor);
  root.style.setProperty('--theme-dark', preset.darkColor);
  root.style.setProperty('--theme-light', preset.lightColor);
  root.style.setProperty('--theme-surface', preset.surfaceColor);
  root.style.setProperty('--theme-accent', preset.accentColor);
  root.style.setProperty('--theme-sidebar-bg', preset.sidebarBg);
  root.style.setProperty('--theme-gradient', preset.gradient);
  root.style.setProperty('--bg-main', preset.surfaceColor);
  // Synchronized --color-* semantic tokens
  root.style.setProperty('--color-primary', preset.primaryColor);
  root.style.setProperty('--color-secondary', preset.secondaryColor);
  root.style.setProperty('--color-accent', preset.accentColor);
  root.style.setProperty('--color-background', preset.surfaceColor);
  root.style.setProperty('--color-surface', preset.lightColor);
  root.style.setProperty('--color-sidebar', preset.sidebarBg);
  root.style.setProperty('--color-header', '#FFFFFF');
  root.style.setProperty('--color-card', '#FFFFFF');
  root.style.setProperty('--color-text', '#1E293B');
  root.style.setProperty('--color-muted', '#64748B');
  root.style.setProperty('--color-border', '#E2E8F0');
  root.style.setProperty('--color-hover', preset.lightColor);
  root.style.setProperty('--color-active', preset.darkColor);
}

interface BrandingConfig {
  logoUrl: string;
  logoSize: number;
}

export interface CustomThemeConfig {
  primaryColor: string;
  secondaryColor: string;
  actionColor: string;
  sidebarMode: 'gradient' | 'solid' | 'light';
}

const DEFAULT_CUSTOM: CustomThemeConfig = {
  primaryColor: '#CC0000',
  secondaryColor: '#800000',
  actionColor: '#16A34A',
  sidebarMode: 'gradient',
};

function buildCustomPreset(cfg: CustomThemeConfig): ThemePreset {
  const isLight = cfg.sidebarMode === 'light';
  const grad = `linear-gradient(135deg, ${cfg.primaryColor} 0%, ${cfg.secondaryColor} 100%)`;
  const sidebarBg = isLight
    ? '#FFFFFF'
    : cfg.sidebarMode === 'solid'
    ? cfg.primaryColor
    : `linear-gradient(180deg, ${cfg.primaryColor} 0%, ${cfg.secondaryColor} 100%)`;
  return {
    id: 'custom',
    name: 'Custom Brand Theme',
    category: 'special',
    subtitle: `Custom (${cfg.primaryColor} / ${cfg.secondaryColor})`,
    primaryColor: cfg.primaryColor,
    secondaryColor: cfg.actionColor,
    darkColor: cfg.secondaryColor,
    lightColor: '#F8F9FB',
    surfaceColor: '#F8F9FB',
    accentColor: isLight ? cfg.primaryColor : '#FFD400',
    sidebarBg,
    gradient: grad,
    isLightSidebar: isLight,
  };
}

interface ThemeContextValue {
  theme: string;
  previewTheme: string | null;
  effectiveTheme: string;
  activePreset: ThemePreset;
  presets: ThemePreset[];
  customConfig: CustomThemeConfig;
  setCustomConfig: (cfg: CustomThemeConfig) => void;
  branding: BrandingConfig;
  setBranding: (next: BrandingConfig) => void;
  refreshBranding: () => Promise<void>;
  setPreviewTheme: (id: string | null) => void;
  applyTheme: (id: string, persistToServer?: boolean, customOverride?: CustomThemeConfig) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<string>(() => {
    const saved = localStorage.getItem('nkw_theme');
    if (saved && (saved === 'custom' || THEME_PRESETS.some((p) => p.id === saved))) return saved;
    return 'gradient-royal-red';
  });
  const [customConfig, setCustomConfig] = useState<CustomThemeConfig>(() => {
    try {
      const raw = localStorage.getItem('nkw_custom_theme');
      if (raw) return { ...DEFAULT_CUSTOM, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_CUSTOM;
  });
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const [branding, setBranding] = useState<BrandingConfig>({
    logoUrl: `${import.meta.env.BASE_URL}assets/official-emblem.png`,
    logoSize: 56,
  });

  const effectiveTheme = previewTheme || theme;
  const activePreset =
    effectiveTheme === 'custom'
      ? buildCustomPreset(customConfig)
      : THEME_PRESETS.find((p) => p.id === effectiveTheme) || THEME_PRESETS[0];

  const refreshBranding = async () => {
    try {
      const b = await apiFetch<BrandingConfig>('/api/backups/branding');
      if (b?.logoUrl) {
        setBranding({ logoUrl: b.logoUrl, logoSize: b.logoSize || 56 });
      }
    } catch {
      // ignore
    }
  };

  // Load persisted global LAN theme & branding from backend on boot
  useEffect(() => {
    apiFetch<{ themeId: string; customTheme?: Partial<CustomThemeConfig> | null }>('/api/backups/theme')
      .then((res) => {
        if (res?.customTheme) {
          const merged = { ...DEFAULT_CUSTOM, ...res.customTheme };
          setCustomConfig(merged);
          localStorage.setItem('nkw_custom_theme', JSON.stringify(merged));
        }
        if (res?.themeId && (res.themeId === 'custom' || THEME_PRESETS.some((p) => p.id === res.themeId))) {
          setTheme(res.themeId);
          localStorage.setItem('nkw_theme', res.themeId);
        }
      })
      .catch(() => {});
    refreshBranding();
  }, []);

  useEffect(() => {
    applyCssVariables(activePreset);
  }, [activePreset]);

  const applyTheme = async (id: string, persistToServer = true, customOverride?: CustomThemeConfig) => {
    if (id !== 'custom' && !THEME_PRESETS.some((p) => p.id === id)) return;
    const cfgToSave = customOverride || customConfig;
    if (customOverride) {
      setCustomConfig(customOverride);
      localStorage.setItem('nkw_custom_theme', JSON.stringify(customOverride));
    }
    setTheme(id);
    setPreviewTheme(null);
    localStorage.setItem('nkw_theme', id);
    if (persistToServer) {
      try {
        await apiFetch('/api/backups/theme', {
          method: 'PUT',
          body: JSON.stringify({
            themeId: id,
            ...(id === 'custom' ? { customTheme: cfgToSave } : {}),
          }),
        });
      } catch {
        // Non-admin or offline fallback keeps local preview
      }
    }
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        previewTheme,
        effectiveTheme,
        activePreset,
        presets: THEME_PRESETS,
        customConfig,
        setCustomConfig,
        branding,
        setBranding,
        refreshBranding,
        setPreviewTheme,
        applyTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
