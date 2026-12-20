import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { I18nProvider } from './lib/i18n';
import { ThemeProvider } from './lib/theme';
import { AppShell } from './components/AppShell';
import { LoadingState } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { MembersPage } from './pages/MembersPage';
import { AddMemberWizardPage } from './pages/AddMemberWizardPage';
import { MemberProfilePage } from './pages/MemberProfilePage';
import { AiExtractionReviewPage } from './pages/AiExtractionReviewPage';
import { QrCardPage } from './pages/QrCardPage';
import { QrVerifyPage } from './pages/QrVerifyPage';
import { OfficersPage } from './pages/OfficersPage';
import { RolesPermissionsPage } from './pages/RolesPermissionsPage';
import { SmsCenterPage } from './pages/SmsCenterPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SystemBackupPage } from './pages/SystemBackupPage';
import { CooperativeBankPage } from './pages/CooperativeBankPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ImportExportPage } from './pages/ImportExportPage';
import { BackupsPage } from './pages/BackupsPage';
import { UsersPage } from './pages/UsersPage';
import { ElectoralDivisionsPage } from './pages/ElectoralDivisionsPage';
import { GnDivisionsPage } from './pages/GnDivisionsPage';
import { PollingStationsPage } from './pages/PollingStationsPage';
import { ThemeSettingsPage } from './pages/ThemeSettingsPage';
import { ComputerManagementPage } from './pages/ComputerManagementPage';
import { SystemHealthPage } from './pages/SystemHealthPage';
import { DeviceGate } from './components/DeviceGate';

function ProtectedRoute({
  children,
  permission,
}: {
  children: React.ReactNode;
  permission?: string;
}) {
  const { user, loading, hasPermission } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <LoadingState label="Verifying cooperative session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (permission && !hasPermission(permission)) {
    return (
      <AppShell>
        <div className="rounded-lg bg-light-error-container border border-light-error p-6 text-light-on-error-container">
          <h2 className="font-headline text-title-md">Access Restricted</h2>
          <p className="font-body text-body-sm mt-1">
            Your role ({user.roleName}) does not have permission ({permission}) to access this module.
          </p>
        </div>
      </AppShell>
    );
  }
  return <AppShell>{children}</AppShell>;
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <DeviceGate>
            <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verify/:token" element={<QrVerifyPage />} />

            <Route path="/dashboard" element={<ProtectedRoute permission="dashboard:view"><DashboardPage /></ProtectedRoute>} />
            <Route path="/members" element={<ProtectedRoute permission="members:view"><MembersPage /></ProtectedRoute>} />
            <Route path="/members/new" element={<ProtectedRoute permission="members:create"><AddMemberWizardPage /></ProtectedRoute>} />
            <Route path="/members/:id" element={<ProtectedRoute permission="members:view"><MemberProfilePage /></ProtectedRoute>} />
            <Route path="/documents" element={<ProtectedRoute permission="members:view"><DocumentsPage /></ProtectedRoute>} />
            <Route path="/recommendations" element={<ProtectedRoute permission="members:view"><RecommendationsPage /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute permission="members:view"><ReportsPage /></ProtectedRoute>} />
            <Route path="/ai-review" element={<ProtectedRoute permission="registration:view"><AiExtractionReviewPage /></ProtectedRoute>} />
            <Route path="/qr-cards" element={<ProtectedRoute permission="documents_qr:view"><QrCardPage /></ProtectedRoute>} />
            <Route path="/qr-cards/:memberId" element={<ProtectedRoute permission="documents_qr:view"><QrCardPage /></ProtectedRoute>} />
            <Route path="/officers" element={<ProtectedRoute permission="officers:view"><OfficersPage /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute permission="system:view"><UsersPage /></ProtectedRoute>} />
            <Route path="/roles" element={<ProtectedRoute permission="system:view"><RolesPermissionsPage /></ProtectedRoute>} />
            <Route path="/sms" element={<ProtectedRoute permission="sms:view"><SmsCenterPage /></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
            <Route path="/audit" element={<ProtectedRoute permission="system:view"><AuditLogsPage /></ProtectedRoute>} />
            <Route path="/import-export" element={<ProtectedRoute permission="members:create"><ImportExportPage /></ProtectedRoute>} />
            <Route path="/backups" element={<ProtectedRoute permission="system:view"><BackupsPage /></ProtectedRoute>} />
            <Route path="/admin-areas/electoral-divisions" element={<Navigate to="/admin-areas/polling-stations" replace />} />
            <Route path="/admin-areas/gn-divisions" element={<ProtectedRoute permission="members:view"><GnDivisionsPage /></ProtectedRoute>} />
            <Route path="/admin-areas/polling-stations" element={<ProtectedRoute permission="members:view"><PollingStationsPage /></ProtectedRoute>} />
            <Route path="/finance" element={<ProtectedRoute permission="finance:view"><CooperativeBankPage /></ProtectedRoute>} />
            <Route path="/system" element={<ProtectedRoute><SystemBackupPage /></ProtectedRoute>} />
            <Route path="/system/themes" element={<ProtectedRoute><ThemeSettingsPage /></ProtectedRoute>} />
            <Route path="/system/computers" element={<ProtectedRoute permission="system:manage"><ComputerManagementPage /></ProtectedRoute>} />
            <Route path="/system/health" element={<ProtectedRoute permission="system:view"><SystemHealthPage /></ProtectedRoute>} />

            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
            </BrowserRouter>
          </DeviceGate>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
export default App;
