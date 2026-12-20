import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../lib/theme';
import {
  BarChart3,
  Bell,
  ChevronDown,
  ChevronRight,
  DatabaseBackup,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ScanText,
  Search,
  Settings,
  Shield,
  MessageSquare,
  User,
  UserCheck,
  UserCog,
  Users,
  Vote,
  X,
  Monitor,
  Activity,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { apiFetch } from '../lib/api';
import { Avatar } from './ui';

interface NavSubItem {
  to: string;
  label: string;
}

interface NavCategory {
  id: string;
  to: string;
  icon: LucideIcon;
  label: string;
  permission?: string;
  subItems?: NavSubItem[];
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const { lang, setLang, t } = useI18n();
  const { effectiveTheme, activePreset, branding } = useTheme();
  const isFiverr = Boolean(activePreset.isLightSidebar);
  const navigate = useNavigate();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('nkw_sidebar_collapsed') !== '0');
  const [openCat, setOpenCat] = useState<string>('dashboard');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    members: Array<{
      id: string;
      membershipNo: string;
      fullNameEn: string;
      fullNameSi?: string | null;
      nicMasked: string;
      mobile: string;
      gnDivision: string;
      electoralDivision?: { code: string; name: string } | null;
      status: string;
    }>;
    officers: Array<{ id: string; officerCode: string; fullNameEn: string; designation: string }>;
  } | null>(null);

  const categories: NavCategory[] = useMemo(
    () =>
      [
        {
          id: 'dashboard',
          to: '/dashboard',
          icon: LayoutDashboard,
          label: t('dashboard'),
          permission: 'dashboard:view',
        },
        {
          id: 'members',
          to: '/members',
          icon: Users,
          label: t('memberManagement'),
          permission: 'members:view',
          subItems: [
            { to: '/members', label: t('allMembers') },
            { to: '/members/new', label: t('addNewMember') },
            { to: '/members?lostOnly=true', label: t('lostMembers') },
            { to: '/members?updatedOnly=true', label: t('memberProfileUpdates') },
          ],
        },
        {
          id: 'electoral',
          to: '/admin-areas/gn-divisions',
          icon: Vote,
          label: 'Division Management',
          permission: 'members:view',
          subItems: [
            { to: '/admin-areas/gn-divisions', label: t('gnDivisionMgmt') },
            { to: '/admin-areas/polling-stations', label: 'Polling Division Management' },
            { to: '/import-export', label: t('importExportSub') },
          ],
        },
        {
          id: 'qr',
          to: '/qr-cards',
          icon: QrCode,
          label: t('qrCodesCat'),
          permission: 'documents_qr:view',
          subItems: [
            { to: '/qr-cards', label: t('allMembershipCards') },
            { to: '/qr-cards?mode=generate', label: t('generateQrCards') },
            { to: '/qr-cards?mode=print', label: t('printMembershipCards') },
            { to: '/verify/preview', label: t('cardVerification') },
          ],
        },
        {
          id: 'scanner',
          to: '/ai-review',
          icon: ScanText,
          label: t('documentsScannerCat'),
          permission: 'registration:view',
          subItems: [
            { to: '/ai-review', label: t('scanApplication') },
            { to: '/ai-review?tab=upload', label: t('uploadApplication') },
            { to: '/ai-review?tab=docs', label: t('scannedDocuments') },
            { to: '/ai-review?tab=review', label: t('reviewExtractedData') },
            { to: '/ai-review?tab=history', label: t('scanHistory') },
          ],
        },
        {
          id: 'reports',
          to: '/reports',
          icon: BarChart3,
          label: t('reportsCat'),
          permission: 'members:view',
          subItems: [
            { to: '/reports?type=complete_register', label: t('memberReports') },
            { to: '/reports?type=service_center_summary', label: t('electoralDivisionReports') },
            { to: '/reports?type=gn_division_summary', label: t('gnDivisionReports') },
            { to: '/reports?type=updated_members', label: t('membershipUpdateReports') },
            { to: '/import-export', label: t('importReports') },
            { to: '/reports?type=active_members', label: t('exportReports') },
          ],
        },
        {
          id: 'officers',
          to: '/officers',
          icon: UserCheck,
          label: t('officerManagement'),
          permission: 'officers:view',
          subItems: [
            { to: '/officers', label: t('allOfficers') },
            { to: '/officers?action=new', label: t('addNewOfficer') },
            { to: '/officers?tab=details', label: t('officerDetails') },
          ],
        },
        {
          id: 'users',
          to: '/users',
          icon: UserCog,
          label: t('userManagement'),
          permission: 'system:view',
          subItems: [
            { to: '/users', label: t('allUsers') },
            { to: '/officers?action=new', label: t('addNewUser') },
            { to: '/roles', label: t('rolesPermissions') },
          ],
        },
        {
          id: 'sms',
          to: '/sms',
          icon: MessageSquare,
          label: t('smsManagement'),
          permission: 'sms:view',
          subItems: [
            { to: '/sms?mode=single', label: t('sendSingleSms') },
            { to: '/sms?mode=bulk', label: t('bulkSms') },
            { to: '/sms?tab=gateway', label: t('smsGatewaySettings') },
            { to: '/sms?tab=reports', label: t('smsHistory') },
          ],
        },
        {
          id: 'backups',
          to: '/backups',
          icon: DatabaseBackup,
          label: t('backupRestore'),
          permission: 'system:view',
          subItems: [
            { to: '/backups', label: t('createBackup') },
            { to: '/backups?tab=history', label: t('backupHistory') },
            { to: '/backups?tab=restore', label: t('restoreBackup') },
            { to: '/system', label: t('backupConfig') },
          ],
        },
        {
          id: 'settings',
          to: '/system',
          icon: Settings,
          label: t('systemSettings'),
          subItems: [
            { to: '/system', label: t('generalSettings') },
            { to: '/system?tab=institution', label: t('institutionSettings') },
            { to: '/system?tab=language', label: t('languageSettings') },
            { to: '/audit', label: t('securitySettings') },
            { to: '/system?tab=master', label: t('appConfiguration') },
            { to: '/system/themes', label: 'Color & Theme Settings' },
          ],
        },
        {
          id: 'devices',
          to: '/system/computers',
          icon: Monitor,
          label: 'Devices',
          permission: 'system:manage',
          subItems: [
            { to: '/system/computers', label: 'All Computers' },
            { to: '/system/computers?tab=add', label: 'Add New Computer' },
            { to: '/system/computers?tab=active', label: 'Active Computers' },
            { to: '/system/computers?tab=inactive', label: 'Inactive Computers' },
            { to: '/system/computers?tab=blocked', label: 'Blocked Computers' },
            { to: '/system/computers?tab=requests', label: 'Device Requests' },
            { to: '/system/computers?tab=sessions', label: 'Active Sessions' },
            { to: '/system/computers?tab=logs', label: 'Computer Activity Logs' },
            { to: '/system/computers?tab=settings', label: 'Device Settings' },
          ],
        },
        {
          id: 'health',
          to: '/system/health',
          icon: Activity,
          label: 'System Health',
          permission: 'system:view',
          subItems: [
            { to: '/system/health', label: 'System Health Dashboard' },
            { to: '/system/health?tab=checks', label: 'Automatic Health Checks' },
            { to: '/system/health?tab=errors', label: 'Bug & Error Reports' },
            { to: '/system/health?tab=reminders', label: 'Maintenance Reminders' },
            { to: '/system/health?tab=backups', label: 'Backup Monitoring' },
            { to: '/system/health?tab=diagnostics', label: 'System Diagnostics' },
            { to: '/system/health?tab=history', label: 'Maintenance History' },
            { to: '/system/health?tab=settings', label: 'Monitoring Settings' },
          ],
        },
      ].filter((c) => !c.permission || hasPermission(c.permission)),
    [t, hasPermission]
  );

  // Automatically expand the active category matching the current route
  useEffect(() => {
    const p = location.pathname;
    if (p.startsWith('/members')) setOpenCat('members');
    else if (p.startsWith('/admin-areas') || p.startsWith('/import-export')) setOpenCat('electoral');
    else if (p.startsWith('/qr-cards')) setOpenCat('qr');
    else if (p.startsWith('/ai-review')) setOpenCat('scanner');
    else if (p.startsWith('/reports')) setOpenCat('reports');
    else if (p.startsWith('/officers')) setOpenCat('officers');
    else if (p.startsWith('/users') || p.startsWith('/roles')) setOpenCat('users');
    else if (p.startsWith('/sms')) setOpenCat('sms');
    else if (p.startsWith('/backups')) setOpenCat('backups');
    else if (p.startsWith('/system/computers')) setOpenCat('devices');
    else if (p.startsWith('/system/health')) setOpenCat('health');
    else if (p.startsWith('/system') || p.startsWith('/audit')) setOpenCat('settings');
    else setOpenCat('dashboard');
  }, [location.pathname]);

  useEffect(() => {
    apiFetch<{ unreadCount: number }>('/api/notifications')
      .then((res) => setUnreadCount(res.unreadCount))
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('global-erp-search')?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const id = setTimeout(async () => {
      try {
        const res = await apiFetch<typeof searchResults>(`/api/dashboard/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res);
      } catch {
        setSearchResults(null);
      }
    }, 200);
    return () => clearTimeout(id);
  }, [searchQuery]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('nkw_sidebar_collapsed', next ? '1' : '0');
      return next;
    });
  };

  const handleLogout = async () => {
    if (!window.confirm('Sign out from Nikaweriya Cooperative Management System?')) return;
    await logout();
    navigate('/login');
  };

  const pageMeta = useMemo(() => {
    const p = location.pathname;
    if (p.startsWith('/members/new')) return { crumb: t('memberManagement'), title: t('addNewMember') };
    if (p.startsWith('/members/')) return { crumb: t('memberManagement'), title: 'Member Profile' };
    if (p.startsWith('/members')) return { crumb: t('memberManagement'), title: t('allMembers') };
    if (p.startsWith('/admin-areas/gn-divisions')) return { crumb: 'Division Management', title: t('gnDivisionMgmt') };
    if (p.startsWith('/admin-areas/polling-stations')) return { crumb: 'Division Management', title: 'Polling Division Management' };
    if (p.startsWith('/import-export')) return { crumb: 'Division Management', title: t('bulkImportMembers') };
    if (p.startsWith('/qr-cards')) return { crumb: t('qrCodesCat'), title: t('allMembershipCards') };
    if (p.startsWith('/ai-review')) return { crumb: t('documentsScannerCat'), title: t('reviewExtractedData') };
    if (p.startsWith('/reports')) return { crumb: t('reportsCat'), title: t('memberReports') };
    if (p.startsWith('/officers')) return { crumb: t('officerManagement'), title: t('allOfficers') };
    if (p.startsWith('/users')) return { crumb: t('userManagement'), title: t('allUsers') };
    if (p.startsWith('/roles')) return { crumb: t('userManagement'), title: t('rolesPermissions') };
    if (p.startsWith('/sms')) return { crumb: t('smsManagement'), title: t('smsManagement') };
    if (p.startsWith('/backups')) return { crumb: t('backupRestore'), title: t('backupRestore') };
    if (p.startsWith('/audit')) return { crumb: t('systemSettings'), title: t('securitySettings') };
    if (p.startsWith('/system/computers')) return { crumb: 'Devices', title: 'Computer Management' };
    if (p.startsWith('/system/health')) return { crumb: 'System Health', title: 'System Health & Maintenance' };
    if (p.startsWith('/system/themes')) return { crumb: t('systemSettings'), title: 'Color & Theme Settings' };
    if (p.startsWith('/system')) return { crumb: t('systemSettings'), title: t('systemSettings') };
    if (p.startsWith('/notifications')) return { crumb: 'Alerts', title: 'Notifications' };
    return { crumb: t('societyNameSinhala'), title: t('dashboard') };
  }, [location.pathname, t]);

  const SidebarContent = ({ isMobileDrawer = false }: { isMobileDrawer?: boolean }) => {
    const isSlim = collapsed && !isMobileDrawer;
    return (
      <div className="flex flex-col justify-between h-full">
        <div className="flex flex-col min-h-0">
          {/* Sidebar Branding Header */}
          <div
            className={`bg-transparent border-b flex flex-col items-center transition-all duration-300 ${
              isSlim ? 'px-2 py-4' : 'px-4 py-4'
            }`}
            style={{ borderColor: isFiverr ? '#E4E5E7' : 'rgba(255,255,255,0.20)' }}
          >
            <div className="w-full flex items-center justify-between gap-2">
              <Link
                to="/dashboard"
                onClick={() => setDrawerOpen(false)}
                className={`flex items-center gap-3 min-w-0 ${isSlim ? 'mx-auto' : ''}`}
              >
                <div
                  style={!isSlim ? { width: branding.logoSize, height: branding.logoSize } : undefined}
                  className={`${
                    isSlim ? 'w-11 h-11' : ''
                  } rounded-xl bg-white p-1 shrink-0 flex items-center justify-center shadow-sm transition-all duration-300 ${
                    isFiverr ? 'border border-[#E4E5E7]' : ''
                  }`}
                >
                  <img
                    src={branding.logoUrl}
                    alt="Nikaweratiya Coop"
                    className="w-full h-full object-contain"
                  />
                </div>
                {!isSlim && (
                  <div className="flex flex-col min-w-0">
                    <span className={`text-[16px] font-bold leading-tight tracking-tight ${isFiverr ? 'text-[#222325]' : 'text-white'}`}>
                      Nikaweratiya Coop
                    </span>
                    <span className={`text-[12px] font-medium leading-snug truncate mt-0.5 ${isFiverr ? 'text-[#188A5A]' : 'text-[#F5DADA]'}`}>
                      නිකවැරටිය සමූපකාර සමිතිය
                    </span>
                    <span className={`text-[11px] font-medium leading-tight mt-0.5 ${isFiverr ? 'text-[#62646A]' : 'text-white/90'}`}>
                      Nikaweratiya Coop Management System
                    </span>
                  </div>
                )}
              </Link>
            </div>
          </div>

          {/* 11-Category Accordion Sidebar Navigation */}
          <nav aria-label="Main Navigation" className="p-2.5 flex flex-col gap-1 overflow-y-auto overflow-x-visible flex-1">
            {categories.map((cat) => {
              const Icon = cat.icon;
              const isOpen = openCat === cat.id;
              const hasSubs = Boolean(cat.subItems && cat.subItems.length > 0);
              const activeRoute =
                cat.id === 'dashboard'
                  ? location.pathname === '/dashboard'
                  : cat.id === 'members'
                  ? location.pathname.startsWith('/members')
                  : cat.id === 'electoral'
                  ? location.pathname.startsWith('/admin-areas') || location.pathname.startsWith('/import-export')
                  : cat.id === 'settings'
                  ? (location.pathname.startsWith('/system') && !location.pathname.startsWith('/system/computers') && !location.pathname.startsWith('/system/health')) || location.pathname.startsWith('/audit')
                  : location.pathname.startsWith(cat.to);

              return (
                <div key={cat.id} className="flex flex-col">
                  <div className="relative group/nav flex items-center gap-1">
                    <button
                      type="button"
                      title={isSlim ? cat.label : undefined}
                      onClick={() => {
                        if (isSlim) {
                          setCollapsed(false);
                          localStorage.setItem('nkw_sidebar_collapsed', '0');
                          setOpenCat(cat.id);
                          navigate(cat.to);
                        } else if (hasSubs) {
                          setOpenCat(isOpen ? '' : cat.id);
                        } else {
                          navigate(cat.to);
                          setDrawerOpen(false);
                        }
                      }}
                      className={`w-full flex items-center ${isSlim ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'} rounded-lg transition-colors duration-200 focus:outline-none ${
                        isFiverr
                          ? `focus-visible:ring-2 focus-visible:ring-[#1DBF73] ${
                              activeRoute
                                ? 'bg-[#E8F8F0] text-[#0F5138] font-semibold border-l-4 border-[#1DBF73]'
                                : 'text-[#222325] hover:bg-[#F7F9F8]'
                            }`
                          : `focus-visible:ring-2 focus-visible:ring-[#FFD400] ${
                              activeRoute
                                ? 'bg-[#E60000]/90 text-white font-semibold border-l-4 border-[#FFD400] shadow-sm'
                                : 'text-white hover:bg-white/15'
                            }`
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          size={20}
                          className={`shrink-0 transition-transform duration-200 ${
                            isFiverr ? (activeRoute ? 'text-[#1DBF73]' : 'text-[#62646A]') : 'text-white'
                          }`}
                        />
                        {!isSlim && (
                          <span className={`text-[14px] truncate transition-opacity duration-200 ${isFiverr ? '' : 'text-white'}`}>
                            {cat.label}
                          </span>
                        )}
                      </span>
                      {!isSlim && hasSubs && (
                        <ChevronDown
                          size={16}
                          className={`shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''} ${
                            isFiverr ? 'text-[#62646A]' : 'text-white'
                          }`}
                        />
                      )}
                    </button>

                    {isSlim && (
                      <div className="pointer-events-none opacity-0 group-hover/nav:opacity-100 group-focus-within/nav:opacity-100 transition-opacity duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-md bg-[#243746] text-white text-xs font-medium whitespace-nowrap shadow-lg z-50">
                        {cat.label}
                      </div>
                    )}
                  </div>

                  {!isSlim && hasSubs && (
                    <div
                      className={`overflow-hidden transition-all duration-300 pl-7 ml-3 flex flex-col gap-0.5 border-l ${
                        isOpen ? 'max-h-72 py-1 opacity-100' : 'max-h-0 opacity-0'
                      }`}
                      style={{ borderColor: isFiverr ? '#E4E5E7' : 'rgba(255,255,255,0.20)' }}
                    >
                      {cat.subItems!.map((sub) => {
                        const subActive =
                          location.pathname + location.search === sub.to ||
                          (sub.to.indexOf('?') === -1 && location.pathname === sub.to && !location.search);
                        return (
                          <NavLink
                            key={sub.to}
                            to={sub.to}
                            onClick={() => setDrawerOpen(false)}
                            className={`px-2.5 py-1.5 rounded-md text-[13.5px] transition-colors duration-150 truncate focus:outline-none ${
                              isFiverr
                                ? subActive
                                  ? 'bg-[#E8F8F0] text-[#0F5138] font-semibold border-l-2 border-[#1DBF73]'
                                  : 'text-[#62646A] hover:bg-[#F7F9F8] hover:text-[#222325]'
                                : subActive
                                ? 'bg-[#A80000] text-white font-semibold border-l-2 border-[#FFD400]'
                                : 'text-white hover:bg-[#A80000]/80'
                            }`}
                          >
                            {sub.label}
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Authenticated User Profile & Powered by Footer */}
        <div
          className={`p-2.5 border-t relative flex flex-col gap-1.5 ${isFiverr ? 'bg-white' : 'bg-black/15'}`}
          style={{ borderColor: isFiverr ? '#E4E5E7' : 'rgba(255,255,255,0.20)' }}
        >
          {profileMenuOpen && !isSlim && (
            <div className="absolute bottom-full left-2.5 right-2.5 mb-2 bg-white text-light-on-surface rounded-xl shadow-xl border border-light-outline-variant overflow-hidden z-40">
              <Link
                to="/system"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setDrawerOpen(false);
                }}
                className="flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] hover:bg-light-surface-container transition-colors"
              >
                <User size={16} className="text-light-primary" />
                <span>{t('myProfile')}</span>
              </Link>
              <Link
                to="/system"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setDrawerOpen(false);
                }}
                className="flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] hover:bg-light-surface-container transition-colors"
              >
                <Shield size={16} className="text-teal-accent" />
                <span>{t('accountSettings')}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] text-light-error hover:bg-light-error-container transition-colors border-t border-light-outline-variant"
              >
                <LogOut size={16} />
                <span>{t('signOut')}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (isSlim) {
                setCollapsed(false);
                localStorage.setItem('nkw_sidebar_collapsed', '0');
                setProfileMenuOpen(true);
              } else {
                setProfileMenuOpen((p) => !p);
              }
            }}
            className={`w-full flex items-center ${isSlim ? 'justify-center p-1.5' : 'justify-between gap-2.5 p-2'} rounded-xl transition-colors text-left focus:outline-none ${
              isFiverr ? 'hover:bg-[#F7F9F8]' : 'hover:bg-[#B30000]'
            }`}
            title={isSlim ? `${user?.displayName || ''} • Powered by Upwise Digital Solutions` : undefined}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={user?.displayName || 'Officer'} src={user?.photoPath} size="sm" />
              {!isSlim && (
                <div className="flex flex-col min-w-0">
                  <span className={`text-[13.5px] font-semibold truncate ${isFiverr ? 'text-[#222325]' : 'text-white'}`}>{user?.displayName}</span>
                  <span className={`text-[12px] truncate ${isFiverr ? 'text-[#188A5A]' : 'text-[#F5DADA]'}`}>{user?.roleName}</span>
                </div>
              )}
            </div>
            {!isSlim && <ChevronDown size={16} className={`shrink-0 transition-transform duration-200 ${profileMenuOpen ? 'rotate-180' : ''} ${isFiverr ? 'text-[#62646A]' : 'text-white'}`} />}
          </button>

          {!isSlim && (
            <div
              className={`pt-1.5 mt-1 border-t text-center text-[11px] tracking-wide ${isFiverr ? 'text-[#62646A]' : 'text-[#F5DADA]'}`}
              style={{ borderColor: isFiverr ? '#E4E5E7' : 'rgba(255,255,255,0.20)' }}
            >
              Powered by Upwise Digital Solutions
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex">
      {/* Desktop Animated Sidebar (76px compact -> 270px expanded) */}
      <aside
        id="app-sidebar"
        style={{ background: activePreset.sidebarBg }}
        className={`hidden lg:flex shrink-0 min-h-screen sticky top-0 h-screen overflow-visible flex-col transition-[width] duration-300 ease-out border-r ${
          isFiverr ? 'text-[#222325] border-[#E4E5E7]' : 'text-white border-black/15'
        } ${collapsed ? 'w-[76px]' : 'w-[270px]'}`}
      >
        <SidebarContent />
      </aside>

      {/* Mobile Animated Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50 transition-opacity" onClick={() => setDrawerOpen(false)} />
          <aside
            style={{ background: activePreset.sidebarBg }}
            className={`relative z-10 w-[270px] h-full overflow-y-auto flex flex-col shadow-2xl border-r ${
              isFiverr ? 'text-[#222325] border-[#E4E5E7]' : 'text-white border-black/15'
            }`}
          >
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation drawer"
              className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center ${
                isFiverr ? 'bg-[#F7F9F8] text-[#222325]' : 'bg-[#A80000] hover:bg-[#B30000] text-white'
              }`}
            >
              <X size={18} />
            </button>
            <SidebarContent isMobileDrawer />
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Redesigned Premium Top Navigation Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-light-outline-variant px-4 lg:px-6 py-3 flex items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-9 h-9 rounded-lg border border-light-outline-variant flex items-center justify-center text-light-on-surface hover:bg-light-surface-container shrink-0"
            >
              <Menu size={20} />
            </button>

            <button
              type="button"
              id="sidebar-toggle"
              onClick={toggleCollapsed}
              aria-label="Toggle sidebar"
              title={collapsed ? 'Expand Sidebar (270px)' : 'Collapse Sidebar (76px)'}
              className={`hidden lg:inline-flex w-9 h-9 rounded-lg border border-light-outline-variant bg-light-surface-container-low items-center justify-center shrink-0 transition-colors ${
                isFiverr ? 'hover:bg-[#E8F8F0] text-[#1DBF73]' : 'hover:bg-[#FFF1F1] text-[#CC0000]'
              }`}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>

            {/* Breadcrumb & Active Title */}
            <div className="hidden sm:flex flex-col min-w-0">
              <div className="flex items-center gap-1 text-[12px] text-light-on-surface-variant">
                <span className="truncate">{pageMeta.crumb}</span>
                <ChevronRight size={13} className={`shrink-0 ${isFiverr ? 'text-[#1DBF73]' : 'text-[#CC0000]'}`} />
                <span className={`font-semibold truncate ${isFiverr ? 'text-[#188A5A]' : 'text-[#CC0000]'}`}>{pageMeta.title}</span>
              </div>
              <span className="text-[15px] font-bold text-[#222325] truncate">{pageMeta.title}</span>
            </div>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-md flex items-center">
            <Search size={17} className="absolute left-3 text-light-outline pointer-events-none" />
            <input
              id="global-erp-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low pl-9 pr-3 py-2 text-[14px] text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:bg-white focus:ring-1 focus:ring-light-primary"
            />
            {searchResults && (
              <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-light-outline-variant rounded-xl shadow-xl z-40 max-h-80 overflow-y-auto">
                {searchResults.members.length === 0 && searchResults.officers.length === 0 ? (
                  <div className="p-4 text-[14px] text-light-on-surface-variant">No matching members or divisions found.</div>
                ) : (
                  <div className="p-2 flex flex-col gap-1">
                    {searchResults.members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSearchResults(null);
                          navigate(`/members/${m.id}`);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-light-surface-container flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[14px] text-light-on-surface truncate">
                            {m.fullNameEn} {m.fullNameSi ? `• ${m.fullNameSi}` : ''}
                          </div>
                          <div className="font-mono text-[12px] text-light-on-surface-variant truncate">
                            {m.membershipNo} • {m.nicMasked} • {m.gnDivision}
                          </div>
                        </div>
                        <span className="text-[12px] font-semibold text-light-primary shrink-0">{m.status}</span>
                      </button>
                    ))}
                    {searchResults.officers.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSearchResults(null);
                          navigate('/officers');
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-light-surface-container flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-[14px] text-light-on-surface">{o.fullNameEn}</div>
                          <div className="font-mono text-[12px] text-light-on-surface-variant">{o.officerCode} • {o.designation}</div>
                        </div>
                        <span className="text-[12px] font-semibold text-teal-accent">Officer</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Utilities */}
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/system/themes"
              title="Color & Theme Settings (21 Themes)"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-[12px] font-semibold text-light-on-surface transition-colors"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activePreset.primaryColor }}
              />
              <span className="hidden sm:inline">{activePreset.name}</span>
            </Link>

            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'si' : lang === 'si' ? 'ta' : 'en')}
              title="Switch Language (සිංහල / English / தமிழ்)"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-[13px] font-semibold text-light-on-surface"
            >
              <Globe size={16} className="text-teal-accent" />
              <span>{lang === 'si' ? 'සිංහල' : lang === 'ta' ? 'தமிழ்' : 'EN'}</span>
            </button>

            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative w-9 h-9 rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container flex items-center justify-center text-light-on-surface"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-light-primary text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </Link>

            <Link
              to="/system"
              className="hidden md:flex items-center gap-2 pl-2 border-l border-light-outline-variant"
            >
              <Avatar name={user?.displayName || 'Officer'} src={user?.photoPath} size="sm" />
              <div className="hidden xl:flex flex-col leading-tight">
                <span className="text-[13px] font-semibold text-light-on-surface">{user?.displayName}</span>
                <span className="text-[11px] text-light-on-surface-variant">{user?.roleName}</span>
              </div>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 min-w-0">{children}</main>
      </div>
    </div>
  );
}
