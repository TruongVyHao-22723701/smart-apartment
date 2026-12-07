import { Fragment } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './app/AppShell';
import { RoleShell } from './app/RoleShell';
import { ChangePasswordPage } from './features/auth/ChangePasswordPage';
import { LoginPage } from './features/auth/LoginPage';
import { SessionProvider, useSession } from './features/auth/session';
import { AccountAdminPage } from './features/admin/AccountAdminPage';
import { AiControlPage } from './features/admin/AiControlPage';
import { StaffListPage } from './features/admin/StaffListPage';
import { ResidencyPage } from './features/res/ResidencyPage';
import { HistoryPage } from './features/res/HistoryPage';
import { ConfigPage } from './features/config/ConfigPage';
import { AlertsPage } from './features/ntf/AlertsPage';
import { ResidentInboxPage } from './features/ntf/ResidentInboxPage';
import { StaffNoticesPage } from './features/ntf/StaffNoticesPage';
import { FeeBatchPage } from './features/fee/FeeBatchPage';
import { ResidentFeePage } from './features/fee/ResidentFeePage';
import { MeterPage } from './features/meter/MeterPage';
import { IncidentPage } from './features/tkt/IncidentPage';
import { TicketPage } from './features/tkt/TicketPage';
import { AssetScanPage } from './features/mnt/AssetScanPage';
import { MaintenancePage } from './features/mnt/MaintenancePage';
import { VehiclePage } from './features/vehicle/VehiclePage';
import { QrPocPage } from './features/qr-poc/QrPocPage';
import { AccessPassPage } from './features/qr/AccessPassPage';
import { GateLogPage } from './features/qr/GateLogPage';
import { PAY_ROUTES } from './features/pay/routes';
import { GateScanPage } from './features/qr/GateScanPage';
import { opsRoutes } from './features/ops/routes';
import { ModelEvalPage } from './features/model-eval/ModelEvalPage';
import { AmenityPage } from './features/amn/AmenityPage';
import { FaqPage } from './features/faq/FaqPage';
import { FaqDocumentsPage } from './features/faq/FaqDocumentsPage';
import { AssistantPage } from './features/assistant/AssistantPage';
import { KnowledgePage } from './features/assistant/KnowledgePage';
import { AnomalyPage } from './features/anomaly/AnomalyPage';
import { NotificationsPage } from './features/ntf/NotificationsPage';
import { HouseholdPage } from './features/res/household/HouseholdPage';
import { HouseholdQueuePage } from './features/res/household/HouseholdQueuePage';
import { WaterForecastPage } from './features/water-forecast/WaterForecastPage';
import { ContactsPage } from './features/tkt/ContactsPage';
import { IncidentCenterPage } from './features/incident-center/IncidentCenterPage';
import { ParcelsPage } from './features/qr/ParcelsPage';
import { AnalyticsPage } from './features/analytics/AnalyticsPage';
import { UnitDetailPage } from './features/analytics/UnitDetailPage';
import { MyUsagePage } from './features/analytics/MyUsagePage';
import { GuidePage } from './features/analytics/GuidePage';

function SessionRoutes() {
  const { user, loading } = useSession();
  if (loading)
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-semibold">Smart Apartment</h1>
        <p role="status" className="mt-4">
          Đang kiểm tra kết nối và phiên đăng nhập…
        </p>
      </main>
    );
  // CR-004: a flagged account reaches nothing but the change-password screen (any path lands here).
  if (user?.must_change_password)
    return (
      <Routes>
        <Route path="/change-password" element={<ChangePasswordPage key={user.id} />} />
        <Route path="*" element={<Navigate to="/change-password" replace />} />
      </Routes>
    );
  return (
    <Routes>
      <Route path="/dev/qr-poc" element={<QrPocPage key={user?.id ?? 'dev'} />} />
      {/* A focused page of its own (C4C-06): the way out is back to the home page. */}
      <Route
        path="/change-password"
        element={user ? <ChangePasswordPage key={user.id} /> : <Navigate to="/login" replace />}
      />
      {/* FE-UI-01: every signed-in screen keeps the role sidebar (AppShell as a layout route). */}
      <Route element={user ? <AppShell key={user.id} /> : <Navigate to="/login" replace />}>
        <Route
          path="/res"
          element={user ? <ResidencyPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/history"
          element={user ? <HistoryPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/admin/accounts"
          element={user ? <AccountAdminPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/admin/ai"
          element={user ? <AiControlPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/admin/config"
          element={user ? <ConfigPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/notices"
          element={user ? <ResidentInboxPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/staff/notices"
          element={user ? <StaffNoticesPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/alerts"
          element={user ? <AlertsPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/meters"
          element={user ? <MeterPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/vehicles"
          element={user ? <VehiclePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/access-passes"
          element={user ? <AccessPassPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/gate"
          element={user ? <GateScanPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/gate/logs"
          element={user ? <GateLogPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/fee-batches"
          element={user ? <FeeBatchPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/my-fees"
          element={user ? <ResidentFeePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/tickets"
          element={user ? <TicketPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/tickets/:id"
          element={user ? <TicketPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/incidents"
          element={user ? <IncidentPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/parcels"
          element={user ? <ParcelsPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/contacts"
          element={user ? <ContactsPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/incidents/:id"
          element={user ? <IncidentPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/maintenance"
          element={user ? <MaintenancePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/maintenance/scan"
          element={user ? <AssetScanPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/maintenance/work-orders/:id"
          element={user ? <MaintenancePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        {opsRoutes.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={
              user ? (
                <Fragment key={user.id}>{route.element}</Fragment>
              ) : (
                <Navigate to="/login" replace />
              )
            }
          />
        ))}
        <Route
          path="/admin/staff"
          element={user ? <StaffListPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        {PAY_ROUTES.map(({ path, Page }) => (
          <Route
            key={path}
            path={path}
            element={user ? <Page key={user.id} /> : <Navigate to="/login" replace />}
          />
        ))}
        <Route
          path="/amenities"
          element={user ? <AmenityPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/faq"
          element={user ? <FaqPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/anomalies"
          element={user ? <AnomalyPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        {/* D-171: personal notifications of every role; also what a push notification opens (D-135). */}
        <Route
          path="/notifications"
          element={user ? <NotificationsPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/model-evaluation"
          element={user ? <ModelEvalPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/household"
          element={user ? <HouseholdPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/households"
          element={user ? <HouseholdQueuePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/staff/faq-documents"
          element={user ? <FaqDocumentsPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/assistant"
          element={user ? <AssistantPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/staff/assistant-knowledge"
          element={user ? <KnowledgePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/water-forecast"
          element={user ? <WaterForecastPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/incident-center"
          element={user ? <IncidentCenterPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/analytics"
          element={user ? <AnalyticsPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/analytics/units/:id"
          element={user ? <UnitDetailPage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/my-usage"
          element={user ? <MyUsagePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/analytics/guide"
          element={user ? <GuidePage key={user.id} /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/"
          element={user ? <RoleShell key={user.id} /> : <Navigate to="/login" replace />}
        />
      </Route>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <SessionRoutes />
      </SessionProvider>
    </BrowserRouter>
  );
}
