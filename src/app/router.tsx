import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Redirect, Route, Switch } from "react-router-dom";
import { PlatformShell, TenantShell } from "../components/app-shell";
import {
  PlatformGuard,
  RoleGuard,
  TenantGuard,
} from "../components/route-guards";
import { ReconsentGate } from "../components/reconsent-gate";
import { Spinner } from "../components/brand-mark";
import { useAdminTheme } from "../lib/admin-theme";
import { CASHBACK_ENABLED } from "../lib/features";
import { INVENTARIO_ENABLED } from "../lib/inventory-feature";
import { HOTEL_ADMIN_ENABLED } from "../lib/hotel-admin-feature";
import { HOTEL_STAFF_ENABLED } from "../lib/hotel-staff-feature";
import { HOUSEKEEPING_ROLES, RECEPTION_ROLES } from "../lib/hotel-staff";
import { WALLET_CAJA_ENABLED } from "../lib/wallet-caja-feature";
import { KIOSKO_ENABLED } from "../lib/kiosko-feature";
import { BOWLING_ADMIN_ENABLED } from "../lib/bowling-admin-feature";
import { REPARTO_ENABLED } from "../lib/reparto-feature";
import { SCHOOL_ADMIN_ENABLED } from "../lib/school-admin-feature";
import { AGENDA_ENABLED } from "../lib/agenda-feature";
import { AGENDA_ROLES } from "../lib/agenda";
import { CORTES_REPORTE_ENABLED } from "../lib/features";
import { SIN_INTERNET_ENABLED } from "../lib/sin-internet-flag";
import { IA_CONFIG_ENABLED } from "../lib/features";
import {
  useCortesScope,
  useCortesSessionIsolation,
} from "../hooks/use-cortes-session-isolation";

const AuthPage = lazy(() =>
  import("../pages/auth-page").then((module) => ({ default: module.AuthPage })),
);
const AccessSelectionPage = lazy(() =>
  import("../pages/access-selection-page").then((module) => ({
    default: module.AccessSelectionPage,
  })),
);
const TenantDashboardPage = lazy(() =>
  import("../pages/tenant-dashboard-page").then((module) => ({
    default: module.TenantDashboardPage,
  })),
);
const CortesReportePage = lazy(() =>
  import("../pages/cortes-reporte-page").then((module) => ({
    default: module.CortesReportePage,
  })),
);
const SinInternetPage = lazy(() =>
  import("../pages/sin-internet-page").then((module) => ({
    default: module.SinInternetPage,
  })),
);
const AssistantConfigPage = lazy(() =>
  import("../pages/assistant-config-page").then((module) => ({
    default: module.AssistantConfigPage,
  })),
);
const InventarioPage = lazy(() =>
  import("../pages/inventario-page").then((module) => ({
    default: module.InventarioPage,
  })),
);
const LinesLivePage = lazy(() =>
  import("../pages/lines-live-page").then((module) => ({
    default: module.LinesLivePage,
  })),
);
const WalletCajaPage = lazy(() =>
  import("../pages/wallet-caja-page").then((module) => ({
    default: module.WalletCajaPage,
  })),
);
const BowlingAdminPage = lazy(() =>
  import("../pages/bowling-admin-page").then((module) => ({
    default: module.BowlingAdminPage,
  })),
);
const RepartoPage = lazy(() =>
  import("../pages/reparto-page").then((module) => ({
    default: module.RepartoPage,
  })),
);
const HotelAdminPage = lazy(() =>
  import("../pages/hotel-admin-page").then((module) => ({
    default: module.HotelAdminPage,
  })),
);
const HotelStaffPage = lazy(() =>
  import("../pages/hotel-staff-page").then((module) => ({
    default: module.HotelStaffPage,
  })),
);
const AgendaPage = lazy(() =>
  import("../pages/agenda-page").then((module) => ({
    default: module.AgendaPage,
  })),
);
const SchoolAdminPage = lazy(() =>
  import("../pages/school-admin-page").then((module) => ({
    default: module.SchoolAdminPage,
  })),
);
const InvitationsPage = lazy(() =>
  import("../pages/invitations-page").then((module) => ({
    default: module.InvitationsPage,
  })),
);
const OrdersPage = lazy(() =>
  import("../pages/orders-page").then((module) => ({
    default: module.OrdersPage,
  })),
);
const PosPage = lazy(() =>
  import("../pages/pos-page").then((module) => ({ default: module.PosPage })),
);
const KitchenPage = lazy(() =>
  import("../pages/kitchen-page").then((module) => ({
    default: module.KitchenPage,
  })),
);
const MenuPage = lazy(() =>
  import("../pages/menu-page").then((module) => ({ default: module.MenuPage })),
);
const CashbackPage = CASHBACK_ENABLED
  ? lazy(() =>
      import("../pages/cashback-page").then((module) => ({
        default: module.CashbackPage,
      })),
    )
  : null;
const StoreFlowPage = lazy(() =>
  import("../pages/store-flow-page").then((module) => ({
    default: module.StoreFlowPage,
  })),
);
const SpacesPage = lazy(() =>
  import("../pages/spaces-page").then((module) => ({
    default: module.SpacesPage,
  })),
);
const PlatformDashboardPage = lazy(() =>
  import("../pages/platform-dashboard-page").then((module) => ({
    default: module.PlatformDashboardPage,
  })),
);
const EstablishmentsPage = lazy(() =>
  import("../pages/establishments-page").then((module) => ({
    default: module.EstablishmentsPage,
  })),
);
const NotFoundPage = lazy(() =>
  import("../pages/not-found-page").then((module) => ({
    default: module.NotFoundPage,
  })),
);
const InvitationAcceptancePage = lazy(() =>
  import("../pages/invitation-acceptance-page").then((module) => ({
    default: module.InvitationAcceptancePage,
  })),
);
const EmailVerificationPage = lazy(() =>
  import("../pages/email-verification-page").then((module) => ({
    default: module.EmailVerificationPage,
  })),
);
const PasswordRecoveryPage = lazy(() =>
  import("../pages/password-recovery-page").then((module) => ({
    default: module.PasswordRecoveryPage,
  })),
);
const LegalIndexPage = lazy(() =>
  import("../pages/legal-index-page").then((module) => ({
    default: module.LegalIndexPage,
  })),
);
const LegalDocumentPage = lazy(() =>
  import("../pages/legal-document-page").then((module) => ({
    default: module.LegalDocumentPage,
  })),
);
const AccountDeletionPage = lazy(() =>
  import("../pages/account-deletion-page").then((module) => ({
    default: module.AccountDeletionPage,
  })),
);
const StripeOnboardingReturnPage = lazy(() =>
  import("../pages/stripe-onboarding-return-page").then((module) => ({
    default: module.StripeOnboardingReturnPage,
  })),
);
const StudentCounterPage = lazy(() =>
  import("../pages/student-counter-page").then((module) => ({
    default: module.StudentCounterPage,
  })),
);
const StaffManualPage = lazy(() =>
  import("../pages/staff-manual-page").then((module) => ({
    default: module.StaffManualPage,
  })),
);
const MyShiftPage = lazy(() =>
  import("../pages/my-shift-page").then((module) => ({
    default: module.MyShiftPage,
  })),
);
const KioskoPage = lazy(() =>
  import("../pages/kiosko-page").then((module) => ({
    default: module.KioskoPage,
  })),
);
const VilloPage = lazy(() =>
  import("../pages/villo-page").then((module) => ({
    default: module.VilloPage,
  })),
);

function LoadingRoute() {
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status">
      <span className="inline-flex items-center gap-3 font-semibold text-ink">
        <Spinner /> Cargando…
      </span>
    </div>
  );
}

function Deferred({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingRoute />}>{children}</Suspense>;
}

function TenantArea() {
  return (
    <ReconsentGate>
      <TenantGuard>
        <TenantShell>
          <Switch>
            <Route exact path="/app">
              <RoleGuard allowed={["admin"]}>
                <TenantDashboardPage />
              </RoleGuard>
            </Route>
            <Route path="/app/invitaciones">
              <RoleGuard allowed={["admin"]}>
                <InvitationsPage />
              </RoleGuard>
            </Route>
            <Route path="/app/pedidos">
              <RoleGuard allowed={["admin"]}>
                <OrdersPage />
              </RoleGuard>
            </Route>
            {CORTES_REPORTE_ENABLED && (
              <Route path="/app/cortes">
                <RoleGuard allowed={["admin", "cajero"]}>
                  <CortesReportePage />
                </RoleGuard>
              </Route>
            )}
            <Route path="/app/menu">
              <RoleGuard allowed={["admin"]}>
                <MenuPage />
              </RoleGuard>
            </Route>
            {SIN_INTERNET_ENABLED && (
              <Route path="/app/sin-internet">
                <RoleGuard allowed={["admin"]}>
                  <SinInternetPage />
                </RoleGuard>
              </Route>
            )}
            {IA_CONFIG_ENABLED && (
              <Route path="/app/asistente-configuracion">
                <RoleGuard allowed={["admin"]}>
                  <AssistantConfigPage />
                </RoleGuard>
              </Route>
            )}
            {INVENTARIO_ENABLED && (
              <Route path="/app/inventario">
                <RoleGuard allowed={["admin", "cocina"]}>
                  <InventarioPage />
                </RoleGuard>
              </Route>
            )}
            {HOTEL_ADMIN_ENABLED && (
              <Route exact path="/app/hotel">
                <RoleGuard allowed={["admin"]}>
                  <HotelAdminPage section="resumen" />
                </RoleGuard>
              </Route>
            )}
            {HOTEL_ADMIN_ENABLED && (
              <Route exact path="/app/hotel/habitaciones">
                <RoleGuard allowed={["admin"]}>
                  <HotelAdminPage section="habitaciones" />
                </RoleGuard>
              </Route>
            )}
            {HOTEL_ADMIN_ENABLED && (
              <Route exact path="/app/hotel/ajustes">
                <RoleGuard allowed={["admin"]}>
                  <HotelAdminPage section="ajustes" />
                </RoleGuard>
              </Route>
            )}
            {HOTEL_STAFF_ENABLED && (
              <Route exact path="/app/hotel/recepcion">
                <RoleGuard allowed={RECEPTION_ROLES}>
                  <HotelStaffPage section="recepcion" />
                </RoleGuard>
              </Route>
            )}
            {HOTEL_STAFF_ENABLED && (
              <Route exact path="/app/hotel/ama-de-llaves">
                <RoleGuard allowed={HOUSEKEEPING_ROLES}>
                  <HotelStaffPage section="ama-de-llaves" />
                </RoleGuard>
              </Route>
            )}
            {BOWLING_ADMIN_ENABLED && (
              <Route exact path="/app/boliche">
                <RoleGuard allowed={["admin", "cajero", "mesero"]}>
                  <BowlingAdminPage />
                </RoleGuard>
              </Route>
            )}
            <Route path="/app/filas">
              <RoleGuard allowed={["cajero", "admin"]}>
                <LinesLivePage />
              </RoleGuard>
            </Route>
            {WALLET_CAJA_ENABLED && (
              <Route path="/app/saldo">
                <RoleGuard allowed={["cajero", "admin"]}>
                  <WalletCajaPage />
                </RoleGuard>
              </Route>
            )}
            {REPARTO_ENABLED && (
              <Route path="/app/reparto">
                <RoleGuard allowed={["admin", "cajero"]}>
                  <RepartoPage />
                </RoleGuard>
              </Route>
            )}
            {SCHOOL_ADMIN_ENABLED && (
              <Route exact path="/app/escuela">
                <RoleGuard allowed={["admin"]}>
                  <SchoolAdminPage section="ajustes" />
                </RoleGuard>
              </Route>
            )}
            {SCHOOL_ADMIN_ENABLED && (
              <Route exact path="/app/escuela/dias">
                <RoleGuard allowed={["admin"]}>
                  <SchoolAdminPage section="dias" />
                </RoleGuard>
              </Route>
            )}
            {SCHOOL_ADMIN_ENABLED && (
              <Route exact path="/app/escuela/padron">
                <RoleGuard allowed={["admin"]}>
                  <SchoolAdminPage section="padron" />
                </RoleGuard>
              </Route>
            )}
            {SCHOOL_ADMIN_ENABLED && (
              <Route exact path="/app/escuela/tutores">
                <RoleGuard allowed={["admin"]}>
                  <SchoolAdminPage section="tutores" />
                </RoleGuard>
              </Route>
            )}
            {SCHOOL_ADMIN_ENABLED && (
              <Route exact path="/app/escuela/devoluciones">
                <RoleGuard allowed={["admin"]}>
                  <SchoolAdminPage section="devoluciones" />
                </RoleGuard>
              </Route>
            )}
            {AGENDA_ENABLED && (
              <Route exact path="/app/agenda">
                <RoleGuard allowed={AGENDA_ROLES}>
                  <AgendaPage />
                </RoleGuard>
              </Route>
            )}
            {CASHBACK_ENABLED && CashbackPage ? (
              <Route path="/app/cashback">
                <RoleGuard allowed={["admin"]}>
                  <CashbackPage />
                </RoleGuard>
              </Route>
            ) : (
              <Redirect from="/app/cashback" to="/app" />
            )}
            <Route path="/app/flujo">
              <RoleGuard allowed={["admin"]}>
                <StoreFlowPage />
              </RoleGuard>
            </Route>
            <Route path="/app/espacios">
              <RoleGuard allowed={["admin"]}>
                <SpacesPage />
              </RoleGuard>
            </Route>
            <Route path="/app/alumnos">
              <RoleGuard allowed={["admin", "cajero"]}>
                <StudentCounterPage />
              </RoleGuard>
            </Route>
            <Route path="/app/manual">
              <RoleGuard allowed={["admin", "cajero", "mesero", "cocina"]}>
                <StaffManualPage />
              </RoleGuard>
            </Route>
            <Route path="/app/mi-turno">
              <RoleGuard allowed={["cajero", "mesero", "cocina"]}>
                <MyShiftPage />
              </RoleGuard>
            </Route>
            <Route path="/app/cocina">
              <RoleGuard allowed={["cocina"]}>
                <KitchenPage />
              </RoleGuard>
            </Route>
            <Route path="/app/pos">
              <RoleGuard allowed={["admin", "cajero", "mesero"]}>
                <PosPage />
              </RoleGuard>
            </Route>
            <Redirect to="/app" />
          </Switch>
        </TenantShell>
      </TenantGuard>
    </ReconsentGate>
  );
}

function PlatformArea() {
  return (
    <ReconsentGate>
      <PlatformGuard>
        <PlatformShell>
          <Switch>
            <Route exact path="/plataforma">
              <PlatformDashboardPage />
            </Route>
            <Route path="/plataforma/establecimientos">
              <EstablishmentsPage />
            </Route>
            <Redirect to="/plataforma" />
          </Switch>
        </PlatformShell>
      </PlatformGuard>
    </ReconsentGate>
  );
}

export function AppRouter() {
  useAdminTheme();
  // Limpia la caché de cortes al cambiar de sesión aunque la pantalla no esté abierta.
  useCortesSessionIsolation(useCortesScope());
  return (
    <BrowserRouter>
      <Deferred>
        <Switch>
          <Route exact path="/">
            <Redirect to="/acceso" />
          </Route>
          <Route exact path="/acceso">
            <AuthPage surface="tenant" />
          </Route>
          <Route exact path="/accesos">
            <AccessSelectionPage />
          </Route>
          <Route exact path="/invitaciones/aceptar">
            <InvitationAcceptancePage />
          </Route>
          <Route exact path="/acceso/verificar">
            <EmailVerificationPage />
          </Route>
          <Route exact path="/acceso/recuperar">
            <PasswordRecoveryPage />
          </Route>
          <Route exact path="/legal">
            <LegalIndexPage />
          </Route>
          <Route exact path="/legal/terminos/:version">
            <LegalDocumentPage kind="terminos" />
          </Route>
          <Route exact path="/legal/privacidad/:version">
            <LegalDocumentPage kind="privacidad" />
          </Route>
          <Route exact path="/eliminar-cuenta">
            <AccountDeletionPage />
          </Route>
          <Route exact path="/stripe/onboarding/return">
            <StripeOnboardingReturnPage />
          </Route>
          <Route exact path="/villo">
            <VilloPage />
          </Route>
          {KIOSKO_ENABLED && (
            <Route exact path="/kiosko">
              <KioskoPage />
            </Route>
          )}
          <Route path="/app">
            <TenantArea />
          </Route>
          <Route exact path="/plataforma/acceso">
            <AuthPage surface="platform" />
          </Route>
          <Route path="/plataforma">
            <PlatformArea />
          </Route>
          <Route>
            <NotFoundPage />
          </Route>
        </Switch>
      </Deferred>
    </BrowserRouter>
  );
}
