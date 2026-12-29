import { notifySpacesChanged } from "./spaces-changed";
import { VaiinillaApiError } from "./api-error";
import { createIdempotencyKey } from "./idempotency";
import type {
  StudentCard,
  StudentCredential,
  StudentPurchaseItem,
} from "./student-counter";
import {
  clearMixedPaymentAttempt,
  isCompleteScope,
  listPendingMixedPaymentAttempts,
  mixedPaymentLockName,
  mixedPaymentUnavailableKey,
  readMixedPaymentAttempt,
  writeMixedPaymentAttempt,
  type MixedPaymentAttempt,
  type MixedPaymentScope,
} from "./mixed-payment-attempts";
import type {
  LinesLiveBoard,
  ApiEnvelope,
  ApiErrorEnvelope,
  OrderSpace,
  AccountDeletion,
  CashDrawerReport,
  CashLastClose,
  InventoryAlerts,
  MyShift,
  CashSession,
  CashPaymentResult,
  MixedPaymentResult,
  StaffOrderInput,
  StaffOrderResult,
  CashbackRule,
  CashbackRuleInput,
  CatalogCategory,
  CatalogCategoryInput,
  CatalogProduct,
  CatalogProductInput,
  CatalogResponse,
  EstablishmentInput,
  IdentityRegistration,
  IdentityRegistrationInput,
  InvitationAcceptance,
  InvitationRole,
  InvitationStatus,
  PlatformContextResponse,
  PlatformAnalytics,
  PlatformEstablishment,
  PlatformSummary,
  StripeOnboarding,
  StripePlatformConfiguration,
  PlatformCardApproval,
  PlatformCardApprovalDecision,
  LegalVersions,
  OperationalRole,
  OperationalStatus,
  OrderDetail,
  OrderStatus,
  Reconsentimiento,
  SessionAccess,
  StaffInvitation,
  StaffMembership,
  TenantContextResponse,
  TenantAnalytics,
  BookingSettings,
  CourtAvailabilityDay,
  BookingSettingsInput,
  ManagedSpace,
  BusinessSettings,
  BusinessSettingsInput,
  OperationalSettings,
  SpaceUpdateInput,
  UnpaidAccounts,
  SpaceBatchResult,
  SpaceType,
  AbonoMode,
  AccountAbonoResult,
  AccountCollection,
  AccountPaymentMethod,
  CounterRental,
  CounterRentalPayment,
  StaffBooking,
  BookingRefund,
  BookingRefundInput,
  CancelledBooking,
  SpaceAvailability,
  SpaceSessionDetail,
  ClosedSpaceSessionDetail,
  TenantCardPayments,
  ItemRejectionResult,
  PendingRefund,
  PendingRefundsPage,
  RefundMethod,
  StoreImageKind,
  StoreAssistantFile,
  StoreAssistantMessage,
  StoreAssistantReply,
  InventoryMovementInput,
  InventoryOverview,
  InventoryStock,
  SupplyProductLink,
  InventoryMovement,
  InventoryReport,
  InventoryAssistantReply,
  InventoryProduct,
  InventorySupply,
  InventorySupplyInput,
  RecipeLine,
  RecipeLineInput,
  StaffBookingInput,
  VilloDevice,
  VilloDeviceAlert,
  VilloDeviceTokenIssued,
  VilloDeviceUpdateInput,
  HotelChargeInput,
  HotelCheckInInput,
  HotelCheckoutInput,
  HotelRequest,
  HotelRoom,
  HotelRoomBatchInput,
  HotelStay,
  HotelStayList,
  HotelRoomBatchResult,
  HotelSettings,
  HotelSettingsInput,
  HotelSummary,
  WalletCashRecharge,
  HomeAgendaDay,
  HomeOrder,
  WalletClient,
  WalletClientDetail,
  SchoolDayClosure,
  SchoolGuardianRequest,
  SchoolGuardianship,
  SchoolMenuDays,
  SchoolReservedDay,
  SchoolRoster,
  SchoolRosterStudent,
  SchoolSettingsInput,
  SchoolStudentRequest,
} from "../types/api";

// La URL del backend sale de VITE_API_URL: .env.development para `npm run dev` y
// Vercel para cada ambiente (Production → app, Preview → dev.vaiinilla.app y PRs).
export function resolveApiUrl(envUrl: string | undefined): string {
  const url = envUrl?.trim().replace(/\/$/, "");
  if (!url) {
    throw new Error(
      "Falta VITE_API_URL: configúrala en .env.development o en Vercel.",
    );
  }
  return url;
}

const apiUrl = resolveApiUrl(import.meta.env.VITE_API_URL);

/** Base URL of the backend API, for modules (e.g. mesero-api.ts) that need to fetch directly. */
export { apiUrl };

interface RequestOptions extends Omit<RequestInit, "body"> {
  token?: string;
  body?: unknown;
  idempotent?: boolean;
  idempotencyKey?: string;
  expectedStatus?: number;
}

const mixedPaymentLocks = new Map<string, Promise<void>>();

async function withMixedPaymentLock<T>(
  key: string,
  run: () => Promise<T>,
): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks) return locks.request(key, run);

  const previous = mixedPaymentLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => current);
  mixedPaymentLocks.set(key, queued);
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (mixedPaymentLocks.get(key) === queued) mixedPaymentLocks.delete(key);
  }
}

/** Negocio y usuario de la sesión que cobra; el entorno lo pone el cliente (apiUrl). */
export interface MixedPaymentOwner {
  establecimientoId: string;
  usuarioId: string;
}

function mixedPaymentScope(owner: MixedPaymentOwner): MixedPaymentScope {
  const scope = {
    apiUrl,
    establecimientoId: owner.establecimientoId,
    usuarioId: owner.usuarioId,
  };
  if (!isCompleteScope(scope))
    throw new Error(
      "No se pudo identificar la sesión de Caja. Vuelve a entrar antes de cobrar.",
    );
  return scope;
}

function sameMixedPaymentBody(
  a: MixedPaymentAttempt["body"],
  b: MixedPaymentAttempt["body"],
): boolean {
  return (
    a.metodo_pago === b.metodo_pago &&
    a.monto === b.monto &&
    (a.monto_recibido ?? "") === (b.monto_recibido ?? "")
  );
}

/** Manda el intento guardado con su llave. Solo se llama dentro del candado del pedido. */
async function sendMixedPaymentAttempt(
  token: string,
  attempt: MixedPaymentAttempt,
  proof: ReturnType<typeof pickupBody> = {},
): Promise<MixedPaymentResult> {
  try {
    const result = await request<MixedPaymentResult>(
      `/pedidos/${attempt.orderId}/pagos-mixtos`,
      {
        method: "POST",
        token,
        idempotencyKey: attempt.idempotencyKey,
        body: { ...attempt.body, ...proof },
      },
    );
    writeMixedPaymentAttempt({
      ...attempt,
      completedRemaining: result.data.restante,
    });
    return result.data;
  } catch (error) {
    // Estos estados rechazan la solicitud sin aplicar el pago. Un 409 puede
    // ser una repetición cuyo resultado se perdió, así que conserva la clave.
    if (
      error instanceof VaiinillaApiError &&
      [400, 404, 422].includes(error.status)
    ) {
      clearMixedPaymentAttempt(attempt.scope, attempt.orderId);
    }
    throw error;
  }
}

/** Pago mixto con otro pago del mismo pedido aún sin confirmar: hay que reintentar ese primero. */
export class MixedPaymentPendingError extends Error {
  constructor() {
    super(
      "Este pedido tiene un pago pendiente de confirmar. Reintenta ese mismo pago antes de registrar otro.",
    );
    this.name = "MixedPaymentPendingError";
  }
}

type LecturaAccesos = {
  accesses: SessionAccess[];
  reconsentimiento: Reconsentimiento;
};

/** Cuánto se reutiliza una lectura de accesos ya terminada, para las que llegan en la misma carga. */
const ACCESOS_COMPARTIDOS_MS = 5_000;

/** Cuánto se comparte una lectura que sigue en vuelo antes de pedirla de nuevo. */
const ESPERA_MAXIMA_ACCESOS_MS = 30_000;

/** Una sola lectura compartida, de un solo usuario: otro `uid` o `olvidarAccesos()` la descartan. */
let accesosCompartidos:
  | { uid: string; promesa: Promise<LecturaAccesos>; vence: number }
  | null = null;

function olvidarAccesos(): void {
  accesosCompartidos = null;
}

/**
 * Con `uid`, las lecturas de la misma carga comparten una sola petición (en vuelo y unos
 * segundos después). Sin `uid` siempre se consulta, como el selector de accesos.
 */
function leerAccesosCompartido(
  firebaseToken: string,
  uid?: string,
  opciones: { fresco?: boolean } = {},
): Promise<LecturaAccesos> {
  if (!uid) return leerAccesos(firebaseToken);
  const actual = accesosCompartidos;
  if (
    !opciones.fresco &&
    actual &&
    actual.uid === uid &&
    actual.vence > Date.now()
  ) {
    return actual.promesa;
  }
  const entrada = {
    uid,
    // Una petición colgada no se comparte para siempre: pasado el plazo se vuelve a pedir.
    vence: Date.now() + ESPERA_MAXIMA_ACCESOS_MS,
    promesa: leerAccesos(firebaseToken).then(
      (lectura) => {
        if (accesosCompartidos === entrada) {
          entrada.vence = Date.now() + ACCESOS_COMPARTIDOS_MS;
        }
        return lectura;
      },
      (error: unknown) => {
        if (accesosCompartidos === entrada) accesosCompartidos = null;
        throw error;
      },
    ),
  };
  accesosCompartidos = entrada;
  return entrada.promesa;
}

async function leerAccesos(
  firebaseToken: string,
): Promise<LecturaAccesos> {
  const respuesta = await request<SessionAccess[]>("/sesiones/accesos", {
    token: firebaseToken,
    cache: "no-store",
  });
  const meta = respuesta.meta as
    { reconsentimiento?: Reconsentimiento } | undefined;
  const reconsentimiento = meta?.reconsentimiento;
  return {
    accesses: respuesta.data,
    reconsentimiento: {
      requerido: reconsentimiento?.requerido === true,
      terminos_version: reconsentimiento?.terminos_version ?? "",
      privacidad_version: reconsentimiento?.privacidad_version ?? "",
    },
  };
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiEnvelope<T>> {
  const {
    token,
    body,
    idempotent,
    idempotencyKey,
    expectedStatus,
    ...requestOptions
  } = options;
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  const isFormData = body instanceof FormData;
  if (body !== undefined && !isFormData)
    headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
  else if (idempotent) headers.set("Idempotency-Key", createIdempotencyKey());

  const response = await fetch(`${apiUrl}${path}`, {
    ...requestOptions,
    headers,
    body:
      body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    throw new VaiinillaApiError(response.status, {
      code: "HTTP_ERROR",
      message: "El servidor devolvió un estado inesperado.",
    });
  }

  if (response.ok && response.status === 204) {
    return { data: undefined as T, meta: {}, error: null };
  }

  const payload = (await response.json().catch(() => null)) as
    ApiEnvelope<T> | ApiErrorEnvelope | null;

  if (!response.ok || !payload || payload.error) {
    const error = payload?.error ?? {
      code: "HTTP_ERROR",
      message: "El servidor no devolvió una respuesta válida.",
    };
    const retryAfter = Number(response.headers.get("Retry-After")) || undefined;
    throw new VaiinillaApiError(response.status, error, retryAfter);
  }

  return payload;
}

function params(values: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== "") search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

/** Cada cuánto se pregunta por un trabajo del asistente de la tienda. */
export const ASSISTANT_POLL_MS = 2000;

interface StoreAssistantJob {
  trabajo_id: string;
  /** pensando, listo o error. */
  estado: string;
  respuesta?: StoreAssistantReply;
  error?: { code?: string; message?: string } | null;
}

function waitOrAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancelled = () => new DOMException("Cancelado", "AbortError");
    if (signal?.aborted) return reject(cancelled());
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(cancelled());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Lo que se tecleó o escaneó al entregar: 4 dígitos son el código que el cliente dicta en la barra
 * (`codigo_recoger`); lo demás es el token de su QR.
 */
export function pickupBody(pickup?: string): {
  qr_token?: string;
  codigo_recoger?: string;
} {
  const value = pickup?.trim();
  if (!value) return {};
  return /^\d{4}$/.test(value)
    ? { codigo_recoger: value }
    : { qr_token: value };
}

export const api = {
  /** Intento sin confirmar del pedido para esta sesión (entorno, negocio y usuario), si hay. */
  pendingMixedPayment(
    owner: MixedPaymentOwner,
    orderId: string,
  ): MixedPaymentAttempt | null {
    try {
      const attempt = readMixedPaymentAttempt(
        mixedPaymentScope(owner),
        orderId,
      );
      return attempt?.completedRemaining === undefined ? attempt : null;
    } catch {
      return null;
    }
  },

  /** El backend de esta sesión (entorno, negocio y usuario) ya respondió que no tiene el pago mixto. */
  isMixedPaymentUnavailable(owner: MixedPaymentOwner): boolean {
    try {
      return (
        window.sessionStorage.getItem(
          mixedPaymentUnavailableKey(mixedPaymentScope(owner)),
        ) === "1"
      );
    } catch {
      return false;
    }
  },

  /** Lo recuerda en la pestaña para no volver a intentar el endpoint al cerrar y abrir el cobro. */
  markMixedPaymentUnavailable(owner: MixedPaymentOwner): void {
    try {
      window.sessionStorage.setItem(
        mixedPaymentUnavailableKey(mixedPaymentScope(owner)),
        "1",
      );
    } catch {
      // Sin almacenamiento solo dura lo que dure la página.
    }
  },

  /**
   * Reenvía, uno por uno y con su misma llave, solo los intentos sin confirmar de
   * esta sesión. Nunca crea un intento nuevo: si otra pestaña ya lo resolvió, lo salta.
   */
  async recoverPendingMixedPayments(
    token: string,
    owner: MixedPaymentOwner,
  ): Promise<Array<{ orderId: string; result: MixedPaymentResult }>> {
    const scope = mixedPaymentScope(owner);
    const recovered: Array<{ orderId: string; result: MixedPaymentResult }> =
      [];
    for (const { orderId } of listPendingMixedPaymentAttempts(scope)) {
      try {
        const result = await withMixedPaymentLock(
          mixedPaymentLockName(scope, orderId),
          async () => {
            const attempt = readMixedPaymentAttempt(scope, orderId);
            if (!attempt || attempt.completedRemaining !== undefined)
              return null;
            return sendMixedPaymentAttempt(token, attempt);
          },
        );
        if (result) recovered.push({ orderId, result });
      } catch {
        // Queda guardado (salvo rechazo definitivo) y se reintenta desde el pedido o en la siguiente carga.
      }
    }
    return recovered;
  },

  async getLegalVersions(): Promise<LegalVersions> {
    return (await request<LegalVersions>("/publico/legal/vigente")).data;
  },

  /**
   * Registra el token FCM de este navegador. Upsert repetible, sin Idempotency-Key:
   * se llama al entrar y cada vez que FCM rota el token.
   */
  async registerDevice(token: string, fcmToken: string): Promise<void> {
    await request<void>("/devices", {
      method: "POST",
      token,
      body: { fcmToken, plataforma: "web" },
    });
  },

  /** Baja el token al cerrar sesión, para no seguir avisando a quien ya salió. */
  async unregisterDevice(token: string, fcmToken: string): Promise<void> {
    await request<void>(`/devices/${encodeURIComponent(fcmToken)}`, {
      method: "DELETE",
      token,
    });
  },

  async requestEmailVerification(firebaseToken: string): Promise<void> {
    await request<{ aceptado: true }>("/publico/correos/verificacion", {
      method: "POST",
      token: firebaseToken,
    });
  },

  async requestPasswordRecovery(email: string): Promise<void> {
    await request<{ aceptado: true }>("/publico/correos/recuperacion", {
      method: "POST",
      body: { email },
    });
  },

  async registerIdentity(
    firebaseToken: string,
    input: IdentityRegistrationInput,
  ): Promise<IdentityRegistration> {
    return (
      await request<IdentityRegistration>("/identidad/alta", {
        method: "POST",
        token: firebaseToken,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  async deleteOwnAccount(
    firebaseToken: string,
    idempotencyKey: string,
  ): Promise<AccountDeletion> {
    return (
      await request<AccountDeletion>("/identidad/cuenta", {
        method: "DELETE",
        token: firebaseToken,
        idempotencyKey,
        body: { confirmacion: "ELIMINAR" },
      })
    ).data;
  },

  async acceptInvitation(
    firebaseToken: string,
    invitationToken: string,
  ): Promise<InvitationAcceptance> {
    return (
      await request<InvitationAcceptance>("/invitaciones/aceptar", {
        method: "POST",
        token: firebaseToken,
        idempotent: true,
        body: { token: invitationToken },
      })
    ).data;
  },

  /** Con `uid` comparte la lectura con `accessStatus` de la misma carga; sin `uid` siempre consulta. */
  async listAccesses(firebaseToken: string, uid?: string): Promise<SessionAccess[]> {
    return (await leerAccesosCompartido(firebaseToken, uid)).accesses;
  },

  /** Descarta la lectura compartida: al cambiar de usuario o cerrar sesión. */
  forgetAccesses: olvidarAccesos,

  /**
   * Los accesos y si la cuenta tiene que aceptar otra vez los términos: una versión legal nueva
   * también alcanza a quien ya tenía cuenta, así que `requerido` se decide en el servidor.
   */
  accessStatus: leerAccesosCompartido,

  async createTenantContext(
    firebaseToken: string,
    membresiaId: string,
  ): Promise<TenantContextResponse> {
    return (
      await request<TenantContextResponse>("/sesiones/contexto", {
        method: "POST",
        token: firebaseToken,
        body: { membresia_id: membresiaId },
      })
    ).data;
  },

  async listInvitations(
    token: string,
    options: {
      estado?: InvitationStatus;
      cursor?: string;
      limit?: number;
    } = {},
  ): Promise<{ invitations: StaffInvitation[]; cursor: string | null }> {
    const response = await request<StaffInvitation[]>(
      `/personal/invitaciones${params(options)}`,
      {
        token,
      },
    );
    return { invitations: response.data, cursor: response.meta.cursor ?? null };
  },

  async createInvitation(
    token: string,
    input: { email: string; rol: InvitationRole },
    idempotencyKey?: string,
  ): Promise<StaffInvitation> {
    return (
      await request<StaffInvitation>("/personal/invitaciones", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
  },

  async revokeInvitation(token: string, id: string): Promise<StaffInvitation> {
    return (
      await request<StaffInvitation>(`/personal/invitaciones/${id}/revocar`, {
        method: "POST",
        token,
        idempotent: true,
      })
    ).data;
  },

  async resendInvitation(token: string, id: string): Promise<StaffInvitation> {
    return (
      await request<StaffInvitation>(`/personal/invitaciones/${id}/reenviar`, {
        method: "POST",
        token,
        idempotent: true,
      })
    ).data;
  },

  async listStaffMemberships(token: string): Promise<StaffMembership[]> {
    return (
      await request<StaffMembership[]>("/personal/invitaciones/membresias", {
        token,
      })
    ).data;
  },

  async updateStaffMembership(
    token: string,
    id: string,
    rol: InvitationRole,
  ): Promise<StaffMembership> {
    return (
      await request<StaffMembership>(
        `/personal/invitaciones/membresias/${id}`,
        {
          method: "PATCH",
          token,
          idempotent: true,
          body: { rol },
        },
      )
    ).data;
  },

  async deactivateStaffMembership(
    token: string,
    id: string,
  ): Promise<StaffMembership> {
    return (
      await request<StaffMembership>(
        `/personal/invitaciones/membresias/${id}/desactivar`,
        {
          method: "POST",
          token,
          idempotent: true,
        },
      )
    ).data;
  },

  async activeCashSession(token: string): Promise<CashSession | null> {
    return (
      await request<CashSession | null>("/sesiones-caja/activa", { token })
    ).data;
  },

  async openCashSession(
    token: string,
    montoInicial: string,
  ): Promise<CashSession> {
    return (
      await request<CashSession>("/sesiones-caja", {
        method: "POST",
        token,
        idempotent: true,
        body: { monto_inicial: montoInicial },
      })
    ).data;
  },

  async closeCashSession(
    token: string,
    sessionId: string,
    montoFinal: string,
  ): Promise<CashSession> {
    return (
      await request<CashSession>(`/sesiones-caja/${sessionId}/cerrar`, {
        method: "POST",
        token,
        idempotent: true,
        body: { monto_final: montoFinal },
      })
    ).data;
  },

  /** Mi turno: propinas que cobré, entregas, mesas y llamadas de hoy, y propinas de la semana. Personal y admin. */
  async myShift(token: string): Promise<MyShift> {
    return (
      await request<MyShift>("/reportes/mi-turno", { token, cache: "no-store" })
    ).data;
  },

  /** Con la caja cerrada: el último cierre del negocio, o null si nunca se ha cerrado. Caja y admin. */
  async lastCashClose(token: string): Promise<CashLastClose | null> {
    return (
      await request<CashLastClose | null>("/sesiones-caja/ultimo-cierre", {
        token,
        cache: "no-store",
      })
    ).data;
  },

  /** Renglones y totales del cajón de un turno: cuánto debe haber y de dónde sale. Caja y admin. */
  async cashDrawer(
    token: string,
    sessionId: string,
  ): Promise<CashDrawerReport> {
    return (
      await request<CashDrawerReport>(
        `/sesiones-caja/${encodeURIComponent(sessionId)}/movimientos`,
        {
          token,
          cache: "no-store",
        },
      )
    ).data;
  },

  /**
   * Caja mete o saca efectivo con un motivo (3 a 160 caracteres). La llave la da quien llama y se
   * repite en un reintento del mismo movimiento, para que no se anote dos veces.
   */
  async registerCashDrawerMovement(
    token: string,
    sessionId: string,
    movement: { tipo: "entrada" | "salida"; monto: string; motivo: string },
    idempotencyKey: string,
  ): Promise<{ efectivo_esperado: string | null }> {
    const data = (
      await request<{ efectivo_esperado?: string | null }>(
        `/sesiones-caja/${encodeURIComponent(sessionId)}/movimientos`,
        { method: "POST", token, idempotencyKey, body: movement },
      )
    ).data;
    return { efectivo_esperado: data?.efectivo_esperado ?? null };
  },

  /** Aviso de insumos para el personal: agotados, lo que no alcanza para mañana y lo bajo el mínimo. */
  async inventoryAlerts(token: string): Promise<InventoryAlerts> {
    return (
      await request<InventoryAlerts>("/inventario/avisos", {
        token,
        cache: "no-store",
      })
    ).data;
  },

  async operationalStatus(token: string): Promise<OperationalStatus> {
    return (await request<OperationalStatus>("/estado-operativo", { token }))
      .data;
  },

  async tenantAnalytics(
    token: string,
    period: { desde: string; hasta: string },
  ): Promise<TenantAnalytics> {
    return (
      await request<TenantAnalytics>(`/reportes/resumen${params(period)}`, {
        token,
      })
    ).data;
  },

  async cashbackRule(token: string): Promise<CashbackRule | null> {
    return (
      await request<CashbackRule | null>("/wallets/reglas-cashback", { token })
    ).data;
  },

  async configureCashback(
    token: string,
    input: CashbackRuleInput,
  ): Promise<CashbackRule> {
    return (
      await request<CashbackRule>("/wallets/reglas-cashback", {
        method: "POST",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  async listOrders(
    token: string,
    options: {
      estado?: OrderStatus[];
      actualizadoDesde?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ): Promise<{ orders: OrderDetail[]; cursor: string | null }> {
    const response = await request<OrderDetail[]>(
      `/pedidos${params({
        estado: options.estado?.join(","),
        actualizado_desde: options.actualizadoDesde,
        cursor: options.cursor,
        limit: options.limit,
      })}`,
      { token },
    );
    return { orders: response.data, cursor: response.meta.cursor ?? null };
  },

  async getOrder(token: string, id: string): Promise<OrderDetail> {
    return (await request<OrderDetail>(`/pedidos/${id}`, { token })).data;
  },

  async collectCash(
    token: string,
    id: string,
    montoRecibido: string,
    versionEsperada: number,
    propina?: string,
    /** QR o código del cliente, si el negocio pide código para cobrar (migración 225). */
    proof?: string,
  ): Promise<CashPaymentResult> {
    return (
      await request<CashPaymentResult>(`/pedidos/${id}/cobros-efectivo`, {
        method: "POST",
        token,
        idempotent: true,
        body: {
          monto_recibido: montoRecibido,
          version_esperada: versionEsperada,
          ...(propina && propina !== "0.00" ? { propina } : {}),
          ...pickupBody(proof),
        },
      })
    ).data;
  },

  async payOrderMixed(
    token: string,
    owner: MixedPaymentOwner,
    id: string,
    input: {
      metodoPago: "efectivo" | "terminal";
      monto: string;
      montoRecibido?: string;
      proof?: string;
    },
    expectedRemaining: string,
  ): Promise<MixedPaymentResult> {
    const scope = mixedPaymentScope(owner);
    const requestedBody = {
      metodo_pago: input.metodoPago,
      monto: input.monto,
      ...(input.metodoPago === "efectivo" && input.montoRecibido
        ? { monto_recibido: input.montoRecibido }
        : {}),
    };
    return withMixedPaymentLock(mixedPaymentLockName(scope, id), async () => {
      let attempt = readMixedPaymentAttempt(scope, id);
      if (attempt?.completedRemaining !== undefined) {
        // A stale tab must not turn its old balance into a second charge.
        if (attempt.completedRemaining !== expectedRemaining) {
          throw new Error(
            "El saldo del pedido cambió en otra pestaña. Actualiza Caja antes de cobrar de nuevo.",
          );
        }
        attempt = null;
      }
      if (attempt && !sameMixedPaymentBody(attempt.body, requestedBody)) {
        // Otro pago del pedido (otra pestaña o una respuesta perdida) sigue sin confirmar.
        throw new MixedPaymentPendingError();
      }
      if (!attempt) {
        attempt = {
          version: 2,
          scope,
          orderId: id,
          idempotencyKey: createIdempotencyKey(),
          body: requestedBody,
          expectedRemaining,
          createdAt: Date.now(),
        };
        writeMixedPaymentAttempt(attempt);
      }
      // La prueba del cliente va solo en el envío: el intento guardado en la pestaña no lleva su QR.
      return sendMixedPaymentAttempt(token, attempt, pickupBody(input.proof));
    });
  },

  /** La llave la pone quien llama: los reintentos del mismo pedido deben reenviar la misma. */
  async createStaffOrder(
    token: string,
    input: StaffOrderInput,
    idempotencyKey: string,
  ): Promise<StaffOrderResult> {
    return (
      await request<StaffOrderResult>("/pedidos", {
        method: "POST",
        token,
        idempotencyKey,
        body: input,
      })
    ).data;
  },

  async deliverOrder(
    token: string,
    id: string,
    versionEsperada: number,
    qrToken: string,
  ): Promise<OrderDetail> {
    return api.transitionOrder(
      token,
      id,
      "entregado",
      versionEsperada,
      qrToken,
    );
  },

  async transitionOrder(
    token: string,
    id: string,
    targetStatus: Extract<
      OrderStatus,
      "preparando" | "listo" | "entregado" | "no_recogido"
    >,
    expectedVersion: number,
    pickupToken?: string,
  ): Promise<OrderDetail> {
    return (
      await request<OrderDetail>(`/pedidos/${id}/transiciones`, {
        method: "POST",
        token,
        idempotent: true,
        body: {
          estado_objetivo: targetStatus,
          version_esperada: expectedVersion,
          ...pickupBody(pickupToken),
        },
      })
    ).data;
  },

  /** «No vino»: el cliente nunca pasó por su pedido listo. No devuelve dinero solo. */
  async markNotPickedUp(
    token: string,
    id: string,
    expectedVersion: number,
  ): Promise<OrderDetail> {
    return api.transitionOrder(token, id, "no_recogido", expectedVersion);
  },

  /** «Avisar otra vez»: le recuerda al cliente que su pedido sigue listo (uno por minuto). */
  async remindOrder(token: string, id: string): Promise<void> {
    await request<unknown>(`/pedidos/${id}/avisos`, { method: "POST", token });
  },

  /** Caja › Alumnos: busca por nombre o matrícula (2 a 80 letras). */
  async searchStudents(
    token: string,
    query: string,
    signal?: AbortSignal,
  ): Promise<StudentCard[]> {
    return (
      await request<StudentCard[]>(
        `/alumnos?q=${encodeURIComponent(query.trim())}`,
        { token, signal },
      )
    ).data;
  },

  /** El alumno de una credencial QR o de una tarjeta NFC; null si no es de nadie. */
  async findStudentByCredential(
    token: string,
    credential: string,
  ): Promise<StudentCard | null> {
    return (
      (
        await request<StudentCard[]>(
          `/alumnos?credencial=${encodeURIComponent(credential.trim())}`,
          { token },
        )
      ).data[0] ?? null
    );
  },

  /** Cobra de su saldo y manda el pedido a cocina. El PIN solo si su tutor lo puso. */
  async studentPurchase(
    token: string,
    studentId: string,
    items: StudentPurchaseItem[],
    pin: string | null,
    idempotencyKey: string,
  ): Promise<OrderDetail> {
    return (
      await request<OrderDetail>(
        `/alumnos/${encodeURIComponent(studentId)}/compras`,
        {
          method: "POST",
          token,
          idempotencyKey,
          body: { items, ...(pin ? { pin } : {}) },
        },
      )
    ).data;
  },

  /** Hace su credencial QR (la anterior deja de servir) o le liga una tarjeta NFC por su número de serie. */
  async assignStudentCredential(
    token: string,
    studentId: string,
    tipo: "qr" | "nfc",
    valor: string | null,
    idempotencyKey: string,
  ): Promise<StudentCredential> {
    return (
      await request<{ credencial: StudentCredential }>(
        `/alumnos/${encodeURIComponent(studentId)}/credenciales`,
        {
          method: "POST",
          token,
          idempotencyKey,
          body: { tipo, ...(tipo === "nfc" && valor ? { valor } : {}) },
        },
      )
    ).data.credencial;
  },

  /** Entrega el pedido del alumno; su credencial escaneada hace de QR del pedido. */
  async deliverStudentOrder(
    token: string,
    orderId: string,
    expectedVersion: number,
    credential: string | null,
  ): Promise<OrderDetail> {
    return (
      await request<OrderDetail>(`/pedidos/${orderId}/transiciones`, {
        method: "POST",
        token,
        idempotent: true,
        body: {
          estado_objetivo: "entregado",
          version_esperada: expectedVersion,
          ...(credential ? { credencial_alumno: credential } : {}),
        },
      })
    ).data;
  },

  async heartbeat(
    token: string,
    dispositivo: string,
    rol: OperationalRole,
  ): Promise<void> {
    await request<void>("/latidos", {
      method: "POST",
      token,
      body: { dispositivo, rol },
    });
  },

  async catalog(
    token: string,
    options: { includeArchived?: boolean } = {},
  ): Promise<CatalogResponse> {
    return (
      await request<CatalogResponse>(
        options.includeArchived
          ? "/catalogo?incluir_archivados=true"
          : "/catalogo",
        { token },
      )
    ).data;
  },

  /** Solo admin. Saca el producto del menú sin borrarlo; los pedidos viejos lo siguen mostrando. */
  async setProductArchived(
    token: string,
    id: number,
    archived: boolean,
  ): Promise<CatalogProduct> {
    return (
      await request<CatalogProduct>(
        `/catalogo/productos/${id}/${archived ? "archivar" : "desarchivar"}`,
        { method: "POST", token, idempotent: true, body: {} },
      )
    ).data;
  },

  /** Solo admin. Se archiva solo si ya no le quedan productos activos (409 CATEGORY_NOT_EMPTY). */
  async archiveCategory(token: string, id: number): Promise<void> {
    await request(`/catalogo/categorias/${id}/archivar`, {
      method: "POST",
      token,
      idempotent: true,
      body: {},
    });
  },

  /** El asistente sugiere alérgenos por nombre e ingredientes (y la receta, si el producto ya tiene). */
  async suggestAllergens(
    token: string,
    input: {
      nombre: string;
      ingredientes?: string | null;
      descripcion?: string | null;
      productoId?: number | null;
    },
  ): Promise<{ alergenos: string[]; motivo: string | null }> {
    const data = (
      await request<{ alergenos?: string[]; motivo?: string | null }>(
        "/catalogo/productos/alergenos-sugeridos",
        {
          method: "POST",
          token,
          body: {
            nombre: input.nombre.trim(),
            ...(input.descripcion?.trim()
              ? { descripcion: input.descripcion.trim() }
              : {}),
            ...(input.ingredientes?.trim()
              ? { ingredientes: input.ingredientes.trim() }
              : {}),
            ...(input.productoId ? { producto_id: input.productoId } : {}),
          },
        },
      )
    ).data;
    return {
      alergenos: [...new Set((data.alergenos ?? []).map(String))],
      motivo: data.motivo?.trim() || null,
    };
  },

  async createCategory(
    token: string,
    input: CatalogCategoryInput,
    idempotencyKey?: string,
  ): Promise<CatalogCategory> {
    return (
      await request<CatalogCategory>("/catalogo/categorias", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
  },

  async updateCategory(
    token: string,
    id: number,
    input: Partial<CatalogCategoryInput>,
  ): Promise<CatalogCategory> {
    return (
      await request<CatalogCategory>(`/catalogo/categorias/${id}`, {
        method: "PATCH",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  async createProduct(
    token: string,
    input: CatalogProductInput,
    idempotencyKey?: string,
  ): Promise<CatalogProduct> {
    return (
      await request<CatalogProduct>("/catalogo/productos", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
  },

  async updateProduct(
    token: string,
    id: number,
    input: CatalogProductInput,
  ): Promise<CatalogProduct> {
    return (
      await request<CatalogProduct>(`/catalogo/productos/${id}`, {
        method: "PUT",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  async changeProductAvailability(
    token: string,
    id: number,
    disponible: boolean,
  ): Promise<CatalogProduct> {
    return (
      await request<CatalogProduct>(
        `/catalogo/productos/${id}/disponibilidad`,
        {
          method: "POST",
          token,
          idempotent: true,
          body: { disponible },
        },
      )
    ).data;
  },

  async uploadProductImage(
    token: string,
    id: number,
    file: File,
  ): Promise<CatalogProduct> {
    const body = new FormData();
    body.append("imagen", file);
    return (
      await request<CatalogProduct>(`/catalogo/productos/${id}/imagen`, {
        method: "PUT",
        token,
        idempotent: true,
        body,
      })
    ).data;
  },

  async deleteProductImage(token: string, id: number): Promise<CatalogProduct> {
    return (
      await request<CatalogProduct>(`/catalogo/productos/${id}/imagen`, {
        method: "DELETE",
        token,
        idempotent: true,
      })
    ).data;
  },

  async createPlatformContext(
    firebaseToken: string,
  ): Promise<PlatformContextResponse> {
    return (
      await request<PlatformContextResponse>("/plataforma/sesiones/contexto", {
        method: "POST",
        token: firebaseToken,
      })
    ).data;
  },

  async platformSummary(token: string): Promise<PlatformSummary> {
    return (await request<PlatformSummary>("/plataforma/resumen", { token }))
      .data;
  },

  async platformAnalytics(
    token: string,
    period: { desde: string; hasta: string },
  ): Promise<PlatformAnalytics> {
    return (
      await request<PlatformAnalytics>(
        `/plataforma/metricas${params(period)}`,
        { token },
      )
    ).data;
  },

  async listEstablishments(
    token: string,
    options: {
      estado?: "activo" | "suspendido";
      query?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ): Promise<{
    establishments: PlatformEstablishment[];
    cursor: string | null;
  }> {
    const response = await request<PlatformEstablishment[]>(
      `/plataforma/establecimientos${params(options)}`,
      { token },
    );
    return {
      establishments: response.data,
      cursor: response.meta.cursor ?? null,
    };
  },

  async createEstablishment(
    token: string,
    input: EstablishmentInput,
  ): Promise<PlatformEstablishment> {
    return (
      await request<PlatformEstablishment>("/plataforma/establecimientos", {
        method: "POST",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  async updateEstablishment(
    token: string,
    id: string,
    input: Partial<EstablishmentInput>,
  ): Promise<PlatformEstablishment> {
    return (
      await request<PlatformEstablishment>(
        `/plataforma/establecimientos/${id}`,
        {
          method: "PATCH",
          token,
          idempotent: true,
          body: input,
        },
      )
    ).data;
  },

  async changeEstablishmentStatus(
    token: string,
    id: string,
    action: "suspender" | "reactivar",
    motivo: string,
  ): Promise<PlatformEstablishment> {
    return (
      await request<PlatformEstablishment>(
        `/plataforma/establecimientos/${id}/${action}`,
        {
          method: "POST",
          token,
          idempotent: true,
          body: { motivo },
        },
      )
    ).data;
  },

  async inviteFirstAdmin(
    token: string,
    id: string,
    email: string,
  ): Promise<StaffInvitation> {
    return (
      await request<StaffInvitation>(
        `/plataforma/establecimientos/${id}/primer-administrador/invitaciones`,
        {
          method: "POST",
          token,
          idempotent: true,
          body: { email },
        },
      )
    ).data;
  },

  async listManagedSpaces(token: string): Promise<ManagedSpace[]> {
    return (
      await request<ManagedSpace[]>("/espacios/administracion", { token })
    ).data;
  },

  async unpaidAccounts(token: string): Promise<UnpaidAccounts> {
    return (
      await request<UnpaidAccounts>("/espacios/cuentas-sin-pagar", { token })
    ).data;
  },

  /** Cocina rechaza un pedido que no puede preparar; el cliente ve el motivo. */
  async rejectOrder(
    token: string,
    id: string,
    expectedVersion: number,
    motivo: string,
  ): Promise<void> {
    await request(`/pedidos/${id}/cancelaciones`, {
      method: "POST",
      token,
      idempotent: true,
      body: { version_esperada: expectedVersion, motivo },
    });
  },

  /** Rechaza un solo artículo con motivo; el total baja y se devuelve esa parte. */
  async rejectOrderItem(
    token: string,
    id: string,
    itemId: number,
    expectedVersion: number,
    motivo: string,
  ): Promise<ItemRejectionResult> {
    return (
      await request<ItemRejectionResult>(
        `/pedidos/${id}/articulos/${itemId}/rechazos`,
        {
          method: "POST",
          token,
          idempotent: true,
          body: { version_esperada: expectedVersion, motivo },
        },
      )
    ).data;
  },

  async spaceAvailability(token: string): Promise<SpaceAvailability[]> {
    return (
      await request<SpaceAvailability[]>("/espacios/disponibilidad", { token })
    ).data;
  },

  /** Tablero de Caja: cómo va hoy cada fila y cada integrante del personal. Admin y cajero. */
  async linesLive(token: string): Promise<LinesLiveBoard> {
    return (await request<LinesLiveBoard>("/reportes/filas-en-vivo", { token }))
      .data;
  },

  /** Espacios activos del negocio; Caja los usa para saber qué filas hay. Cualquier rol del personal. */
  async spaces(token: string): Promise<OrderSpace[]> {
    const data = (await request<OrderSpace[]>("/espacios", { token })).data;
    return data.map(({ id, nombre, tipo }) => ({ id, nombre, tipo }));
  },

  /** Devoluciones pendientes (sobrante de cuenta, artículo o pedido quitado ya pagado). */
  async pendingRefunds(
    token: string,
    spaceId?: number,
  ): Promise<PendingRefund[]> {
    return (await api.pendingRefundsPage(token, { spaceId })).data;
  },

  /**
   * Igual que `pendingRefunds`, pero también regresa `meta.total_items` (null si el
   * back no lo manda). `limit` y `offset` solo se mandan si se piden: el back viejo
   * regresa hasta 200 filas y los ignora.
   */
  async pendingRefundsPage(
    token: string,
    options: { spaceId?: number; limit?: number; offset?: number } = {},
  ): Promise<PendingRefundsPage> {
    const response = await request<PendingRefund[]>(
      `/devoluciones${params({
        espacio_id: options.spaceId || undefined,
        limit: options.limit,
        offset: options.offset,
      })}`,
      { token, cache: "no-store" },
    );
    const total = Number(response.meta?.total_items);
    return {
      data: response.data,
      totalItems:
        response.meta?.total_items == null || !Number.isFinite(total)
          ? null
          : total,
    };
  },

  /** Caja confirma que ya devolvió el dinero; en efectivo sale del cajón. */
  async confirmRefund(
    token: string,
    id: string,
    metodo: RefundMethod,
    nota?: string,
  ): Promise<PendingRefund> {
    return (
      await request<PendingRefund>(`/devoluciones/${id}/confirmaciones`, {
        token,
        method: "POST",
        idempotent: true,
        body: { metodo, ...(nota ? { nota } : {}) },
      })
    ).data;
  },

  async spaceSession(
    token: string,
    spaceId: number,
  ): Promise<SpaceSessionDetail> {
    return (
      await request<SpaceSessionDetail>(`/espacios/${spaceId}/sesion`, {
        token,
      })
    ).data;
  },

  /** Cuenta de una sesión cerrada (reimpresión del ticket histórico, agrupada por persona). */
  async getClosedSessionAccount(
    token: string,
    spaceId: number,
    sessionId: string,
  ): Promise<ClosedSpaceSessionDetail> {
    return (
      await request<ClosedSpaceSessionDetail>(
        `/espacios/${spaceId}/sesiones/${sessionId}/cuenta`,
        {
          token,
        },
      )
    ).data;
  },

  /**
   * Cobra la cuenta del espacio (pagar al final): toda, o solo `pedidoIds` para dividirla.
   * Con la terminal no hay efectivo recibido ni cambio.
   */
  /** Abona a la cuenta por monto o en partes iguales; al cubrir todo, la cuenta se liquida. */
  async abonarSpaceAccount(
    token: string,
    spaceId: number,
    input: {
      metodo: AccountPaymentMethod;
      modo: AbonoMode;
      monto?: string;
      partes?: number;
      montoRecibido?: string;
      restanteEsperado: string;
      propina?: string;
    },
  ): Promise<AccountAbonoResult> {
    return (
      await request<AccountAbonoResult>(`/espacios/${spaceId}/sesion/abonos`, {
        method: "POST",
        token,
        idempotent: true,
        body: {
          metodo_pago: input.metodo,
          modo: input.modo,
          ...(input.modo === "monto"
            ? { monto: input.monto }
            : { partes: input.partes }),
          ...(input.metodo === "efectivo"
            ? { monto_recibido: input.montoRecibido }
            : {}),
          restante_esperado: input.restanteEsperado,
          ...(input.propina && input.propina !== "0.00"
            ? { propina: input.propina }
            : {}),
        },
      })
    ).data;
  },

  async collectSpaceAccount(
    token: string,
    spaceId: number,
    input: {
      metodo: AccountPaymentMethod;
      montoRecibido?: string;
      totalEsperado: string;
      pedidoIds?: string[];
      propina?: string;
    },
  ): Promise<AccountCollection> {
    return (
      await request<AccountCollection>(`/espacios/${spaceId}/sesion/cobros`, {
        method: "POST",
        token,
        idempotent: true,
        body: {
          metodo_pago: input.metodo,
          ...(input.metodo === "efectivo"
            ? { monto_recibido: input.montoRecibido }
            : {}),
          total_esperado: input.totalEsperado,
          ...(input.pedidoIds ? { pedido_ids: input.pedidoIds } : {}),
          ...(input.propina && input.propina !== "0.00"
            ? { propina: input.propina }
            : {}),
        },
      })
    ).data;
  },

  /**
   * Abre la cuenta de un espacio libre. Con `duracionMin` abre un turno con fin (cancha sin precio).
   * La llave se repite en el reintento del mismo toque para no abrir dos veces.
   */
  async openSpaceSession(
    token: string,
    spaceId: number,
    idempotencyKey: string,
    duracionMin?: number,
  ): Promise<void> {
    await request(`/espacios/${spaceId}/sesion`, {
      method: "POST",
      token,
      idempotencyKey,
      body: duracionMin ? { duracion_min: duracionMin } : {},
    });
  },

  /** Alarga el turno abierto de un espacio; `version` evita alargar una sesión que ya cambió. */
  async extendSpaceSession(
    token: string,
    spaceId: number,
    minutos: number,
    version: number | undefined,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/espacios/${spaceId}/sesion/extensiones`, {
      method: "POST",
      token,
      idempotencyKey,
      body: { minutos, ...(version ? { version } : {}) },
    });
  },

  /** Libera el espacio. El backend lo rechaza con pedidos sin cobrar. */
  async releaseSpace(
    token: string,
    spaceId: number,
    version?: number,
    force = false,
    note?: string,
  ): Promise<void> {
    await request(`/espacios/${spaceId}/sesion/cierres`, {
      method: "POST",
      token,
      idempotent: true,
      body: {
        ...(version ? { version } : {}),
        ...(force ? { forzar: true } : {}),
        ...(force && note ? { nota: note } : {}),
      },
    });
  },

  /**
   * Aparta una cancha en mostrador: `inicio` null = ahora; el fin del turno = renovar.
   * En un boliche van los `jugadores` (el servidor responde PLAYERS_REQUIRED sin ellos, salvo al renovar).
   */
  async startCounterRental(
    token: string,
    input: {
      espacioId: number;
      duracionMin: number;
      inicio: string | null;
      jugadores?: number;
      nombreCliente?: string;
    },
    idempotencyKey?: string,
  ): Promise<CounterRental> {
    const name = input.nombreCliente?.trim();
    return (
      await request<CounterRental>("/reservas", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: {
          espacio_id: input.espacioId,
          duracion_min: input.duracionMin,
          ...(input.inicio ? { inicio: input.inicio } : {}),
          ...(input.jugadores ? { jugadores: input.jugadores } : {}),
          ...(name ? { nombre_cliente: name } : {}),
        },
      })
    ).data;
  },

  /**
   * Cobra en efectivo la renta apartada: con el cobro se ocupa la cancha o se alarga su turno.
   * Un reintento del mismo cobro debe mandar la misma `idempotencyKey` para no cobrar dos veces.
   */
  async payCounterRental(
    token: string,
    rentalId: string,
    montoRecibido: string,
    idempotencyKey?: string,
  ): Promise<CounterRentalPayment> {
    return (
      await request<CounterRentalPayment>(`/reservas/${rentalId}/pago`, {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: { metodo_pago: "efectivo", monto_recibido: montoRecibido },
      })
    ).data;
  },

  /** Suelta el horario apartado si no se cobró. */
  /** Sin `refund` cancela una reserva por pagar; con él cancela una pagada y reembolsa de 0 al total pagado. */
  /**
   * Cancela la reserva; si estaba pagada, `data.reembolso` trae la vía y el monto reales.
   * Un reintento de la misma cancelación debe mandar la misma `idempotencyKey`.
   */
  async cancelCounterRental(
    token: string,
    rentalId: string,
    refund?: BookingRefundInput,
    idempotencyKey?: string,
  ): Promise<CancelledBooking> {
    return (
      await request<CancelledBooking>(`/reservas/${rentalId}/cancelacion`, {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: refund
          ? { motivo: refund.motivo, monto_reembolso: refund.monto_reembolso }
          : undefined,
      })
    ).data;
  },

  /** Reporte de reembolsos de reservas de cancha (solo Administración del negocio). */
  async listBookingRefunds(token: string): Promise<BookingRefund[]> {
    return (await request<BookingRefund[]>("/reservas/reembolsos", { token }))
      .data;
  },

  /** Horario reservable y lo ocupado de cada cancha en un día; sin `date` el back usa hoy. */
  async courtAvailability(
    token: string,
    date?: string,
  ): Promise<CourtAvailabilityDay> {
    const query = date ? `?fecha=${encodeURIComponent(date)}` : "";
    return (
      await request<CourtAvailabilityDay>(`/reservas/disponibilidad${query}`, {
        token,
        cache: "no-store",
      })
    ).data;
  },

  /** Reservas de cancha del día (de clientes y de mostrador). `date` = YYYY-MM-DD. */
  async listStaffBookings(
    token: string,
    date: string,
  ): Promise<StaffBooking[]> {
    return (
      await request<StaffBooking[]>(
        `/reservas?fecha=${encodeURIComponent(date)}`,
        { token },
      )
    ).data;
  },

  /** `null` = el negocio todavía no conecta su cuenta de Stripe. */
  async cardPayments(token: string): Promise<TenantCardPayments | null> {
    return (
      await request<TenantCardPayments | null>("/stripe/configuracion", {
        token,
      })
    ).data;
  },

  /** Enlace de Stripe para conectar la cuenta o completar lo que falta. */
  async startCardPaymentsOnboarding(token: string): Promise<StripeOnboarding> {
    return (
      await request<StripeOnboarding>("/stripe/onboarding", {
        method: "POST",
        token,
        idempotent: true,
      })
    ).data;
  },

  async setCardPayments(
    token: string,
    enabled: boolean,
  ): Promise<TenantCardPayments> {
    return (
      await request<TenantCardPayments>("/stripe/configuracion", {
        method: "PATCH",
        token,
        idempotent: true,
        body: { stripe_enabled: enabled },
      })
    ).data;
  },

  /** El dueño decide si la comisión de la tarjeta se suma al precio (apagado por defecto). */
  async setCardCommissionPassThrough(
    token: string,
    pass: boolean,
  ): Promise<TenantCardPayments> {
    return (
      await request<TenantCardPayments>("/stripe/comision-al-cliente", {
        method: "PATCH",
        token,
        idempotent: true,
        body: { pasar_comision_al_cliente: pass },
      })
    ).data;
  },

  async createSpaceBatch(
    token: string,
    input: {
      tipo: SpaceType;
      prefijo: string;
      desde: number;
      hasta: number;
      capacidad?: number;
    },
    idempotencyKey?: string,
  ): Promise<SpaceBatchResult> {
    const result = (
      await request<SpaceBatchResult>("/espacios/lote", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
    notifySpacesChanged();
    return result;
  },

  async createSpace(
    token: string,
    input: { nombre: string; tipo: SpaceType },
  ): Promise<ManagedSpace> {
    const space = (
      await request<ManagedSpace>("/espacios", {
        method: "POST",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
    notifySpacesChanged();
    return space;
  },

  async updateSpace(
    token: string,
    id: number,
    input: SpaceUpdateInput,
    idempotencyKey?: string,
  ): Promise<ManagedSpace> {
    const space = (
      await request<ManagedSpace>(`/espacios/${id}`, {
        method: "PATCH",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
    notifySpacesChanged();
    return space;
  },

  async businessSettings(token: string): Promise<BusinessSettings> {
    return (
      await request<BusinessSettings>("/establecimiento/configuracion", {
        token,
      })
    ).data;
  },

  async operationalSettings(token: string): Promise<OperationalSettings> {
    return (
      await request<OperationalSettings>(
        "/establecimiento/configuracion/operativa",
        { token },
      )
    ).data;
  },

  async saveBusinessSettings(
    token: string,
    input: BusinessSettingsInput,
  ): Promise<BusinessSettings> {
    return (
      await request<BusinessSettings>("/establecimiento/configuracion", {
        method: "PATCH",
        token,
        body: input,
      })
    ).data;
  },

  async preflightBusinessTransition(
    token: string,
    cambios: Record<string, unknown>,
  ): Promise<import("../types/api").ConfigTransitionPreflight> {
    return (
      await request<import("../types/api").ConfigTransitionPreflight>(
        "/establecimiento/configuracion/transiciones/preflight",
        {
          method: "POST",
          token,
          body: { cambios },
        },
      )
    ).data;
  },

  /** Aplica la transición con la versión que dio la revisión previa. No devuelve la configuración. */
  async applyBusinessTransition(
    token: string,
    cambios: Record<string, unknown>,
    versionEsperada: number,
    idempotencyKey: string,
  ): Promise<void> {
    await request<unknown>("/establecimiento/configuracion/transiciones", {
      method: "POST",
      token,
      body: { cambios, version_esperada: versionEsperada },
      idempotencyKey,
    });
  },

  async preflightPlatformTransition(
    token: string,
    establishmentId: string,
    cambios: Record<string, unknown>,
  ): Promise<import("../types/api").ConfigTransitionPreflight> {
    return (
      await request<import("../types/api").ConfigTransitionPreflight>(
        `/plataforma/establecimientos/${encodeURIComponent(establishmentId)}/configuracion/transiciones/preflight`,
        { method: "POST", token, body: { cambios } },
      )
    ).data;
  },

  async applyPlatformTransition(
    token: string,
    establishmentId: string,
    cambios: Record<string, unknown>,
    versionEsperada: number,
    idempotencyKey: string,
  ): Promise<Record<string, unknown>> {
    return (
      await request<Record<string, unknown>>(
        `/plataforma/establecimientos/${encodeURIComponent(establishmentId)}/configuracion/transiciones`,
        {
          method: "POST",
          token,
          body: { cambios, version_esperada: versionEsperada },
          idempotencyKey,
        },
      )
    ).data;
  },

  async platformVilloDevices(
    token: string,
    signal?: AbortSignal,
  ): Promise<import("../types/api").PlatformVilloDevice[]> {
    const res = await request<
      | import("../types/api").PlatformVilloDevice[]
      | { dispositivos?: import("../types/api").PlatformVilloDevice[] }
    >("/plataforma/villo/dispositivos", { token, signal, cache: "no-store" });
    return Array.isArray(res.data) ? res.data : (res.data?.dispositivos ?? []);
  },

  async platformAuthority(
    firebaseToken: string,
  ): Promise<import("../types/api").PlatformAuthority> {
    return (
      await request<import("../types/api").PlatformAuthority>(
        "/plataforma/sesiones/autoridad",
        {
          token: firebaseToken,
          cache: "no-store",
        },
      )
    ).data;
  },

  async staffShiftsReport(
    token: string,
    signal?: AbortSignal,
  ): Promise<import("../types/api").StaffShiftsReport> {
    return (
      await request<import("../types/api").StaffShiftsReport>(
        "/reportes/turnos-personal",
        { token, signal, cache: "no-store" },
      )
    ).data;
  },

  async setOfflinePause(
    token: string,
    enabled: boolean,
  ): Promise<BusinessSettings> {
    return (
      await request<BusinessSettings>("/establecimiento/configuracion", {
        method: "PATCH",
        token,
        body: { pausa_sin_conexion: enabled },
      })
    ).data;
  },

  /**
   * Los Excel van en `archivos` en cada mensaje (hasta 3, 2 MB cada uno); sin Excel no se manda la clave.
   * `signal` corta la llamada si el usuario cambia de sesión o de negocio antes de que conteste.
   */
  async askStoreAssistant(
    token: string,
    messages: StoreAssistantMessage[],
    files: StoreAssistantFile[] = [],
    signal?: AbortSignal,
  ): Promise<StoreAssistantReply> {
    const body = files.length
      ? { mensajes: messages, archivos: files }
      : { mensajes: messages };
    // Como Expo: se manda como trabajo en segundo plano y se pregunta cada 2 s hasta que conteste.
    // Así una respuesta larga (un menú completo, un Excel) no se corta por el tiempo de la petición.
    const started = (
      await request<{ trabajo_id: string; estado: string }>(
        "/establecimiento/asistente/trabajos",
        { method: "POST", token, body, signal },
      )
    ).data;
    if (typeof started?.trabajo_id !== "string")
      throw new Error("La respuesta no trae trabajo_id.");
    for (;;) {
      await waitOrAbort(ASSISTANT_POLL_MS, signal);
      const job = (
        await request<StoreAssistantJob>(
          `/establecimiento/asistente/trabajos/${encodeURIComponent(started.trabajo_id)}`,
          { token, signal, cache: "no-store" },
        )
      ).data;
      if (job.estado === "listo" && job.respuesta) return job.respuesta;
      if (job.estado === "error")
        throw new Error(
          job.error?.message?.trim() ||
            "El asistente no pudo contestar. Vuelve a intentarlo.",
        );
    }
  },

  /** Insumos activos del inventario (GET /inventario/insumos). */
  async inventorySupplies(token: string): Promise<InventorySupply[]> {
    return (
      await request<{ insumos: InventorySupply[] }>("/inventario/insumos", {
        token,
      })
    ).data.insumos;
  },

  async createInventorySupply(
    token: string,
    input: InventorySupplyInput,
    idempotencyKey?: string,
  ): Promise<InventorySupply> {
    return (
      await request<InventorySupply>("/inventario/insumos", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
  },

  /** Entrada, merma o conteo. El `id` (UUID) evita que un reintento lo cuente dos veces. */
  async registerInventoryMovement(
    token: string,
    input: InventoryMovementInput,
  ): Promise<void> {
    await request("/inventario/movimientos", {
      method: "POST",
      token,
      idempotencyKey: input.id,
      body: input,
    });
  },

  /** Productos del menú vistos desde inventario (id y nombre, con o sin receta). */
  async inventoryProducts(token: string): Promise<InventoryProduct[]> {
    return (
      await request<{ productos: InventoryProduct[] }>(
        "/inventario/productos",
        { token },
      )
    ).data.productos;
  },

  async productRecipe(token: string, productId: number): Promise<RecipeLine[]> {
    return (
      await request<{ producto_id: number; lineas: RecipeLine[] }>(
        `/inventario/productos/${productId}/receta`,
        { token },
      )
    ).data.lineas;
  },

  /** Reemplaza la receta completa del producto. */
  async saveProductRecipe(
    token: string,
    productId: number,
    lines: RecipeLineInput[],
    idempotencyKey?: string,
  ): Promise<void> {
    await request(`/inventario/productos/${productId}/receta`, {
      method: "PUT",
      token,
      idempotent: true,
      idempotencyKey,
      body: { lineas: lines },
    });
  },

  /** Aparta una pista u horario para alguien que llamó; queda por cobrar en Caja con `markBookingCashLater`. */
  async createStaffBooking(
    token: string,
    input: StaffBookingInput,
    idempotencyKey?: string,
  ): Promise<CounterRental> {
    return (
      await request<CounterRental>("/reservas", {
        method: "POST",
        token,
        idempotent: true,
        idempotencyKey,
        body: input,
      })
    ).data;
  },

  /** Efectivo sin monto: la renta queda por cobrar en Caja, como una renta de mostrador. */
  async markBookingCashLater(
    token: string,
    bookingId: string,
    idempotencyKey?: string,
  ): Promise<void> {
    await request(`/reservas/${bookingId}/pago`, {
      method: "POST",
      token,
      idempotent: true,
      idempotencyKey,
      body: { metodo_pago: "efectivo" },
    });
  },

  async uploadStoreImage(
    token: string,
    kind: StoreImageKind,
    file: File,
  ): Promise<BusinessSettings> {
    const body = new FormData();
    body.append("imagen", file);
    return (
      await request<BusinessSettings>(`/establecimiento/${kind}`, {
        method: "PUT",
        token,
        idempotent: true,
        body,
      })
    ).data;
  },

  async deleteStoreImage(
    token: string,
    kind: StoreImageKind,
  ): Promise<BusinessSettings> {
    return (
      await request<BusinessSettings>(`/establecimiento/${kind}`, {
        method: "DELETE",
        token,
        idempotent: true,
      })
    ).data;
  },

  async uploadSpaceImage(
    token: string,
    id: number,
    file: File,
  ): Promise<ManagedSpace> {
    const body = new FormData();
    body.append("imagen", file);
    return (
      await request<ManagedSpace>(`/espacios/${id}/imagen`, {
        method: "PUT",
        token,
        idempotent: true,
        body,
      })
    ).data;
  },

  async deleteSpaceImage(token: string, id: number): Promise<ManagedSpace> {
    return (
      await request<ManagedSpace>(`/espacios/${id}/imagen`, {
        method: "DELETE",
        token,
        idempotent: true,
      })
    ).data;
  },

  async deleteSpace(
    token: string,
    id: number,
  ): Promise<{ id: number; eliminado: boolean }> {
    const result = (
      await request<{ id: number; eliminado: boolean }>(`/espacios/${id}`, {
        method: "DELETE",
        token,
        idempotent: true,
      })
    ).data;
    notifySpacesChanged();
    return result;
  },

  async bookingSettings(token: string): Promise<BookingSettings> {
    return (
      await request<BookingSettings>("/reservas/configuracion", { token })
    ).data;
  },

  async saveBookingSettings(
    token: string,
    input: BookingSettingsInput,
  ): Promise<BookingSettings> {
    return (
      await request<BookingSettings>("/reservas/configuracion", {
        method: "PUT",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  async rotateSpaceQr(token: string, id: number): Promise<ManagedSpace> {
    return (
      await request<ManagedSpace>(`/espacios/${id}/rotar-token`, {
        method: "POST",
        token,
        idempotent: true,
      })
    ).data;
  },

  async createPlatformStripeOnboarding(
    token: string,
    id: string,
    idempotencyKey: string,
  ): Promise<StripeOnboarding> {
    return (
      await request<StripeOnboarding>(
        `/plataforma/establecimientos/${id}/stripe/onboarding`,
        {
          method: "POST",
          token,
          idempotencyKey,
        },
      )
    ).data;
  },

  async uploadEstablishmentImage(
    token: string,
    id: string,
    file: File,
  ): Promise<PlatformEstablishment> {
    const body = new FormData();
    body.append("imagen", file);
    return (
      await request<PlatformEstablishment>(
        `/plataforma/establecimientos/${id}/imagen`,
        {
          method: "PUT",
          token,
          idempotent: true,
          body,
        },
      )
    ).data;
  },

  async resolveMapsLink(
    token: string,
    url: string,
  ): Promise<{ latitud: number; longitud: number }> {
    return (
      await request<{ latitud: number; longitud: number }>(
        "/plataforma/establecimientos/resolver-maps",
        {
          method: "POST",
          token,
          body: { url },
        },
      )
    ).data;
  },

  async linkExistingPlatformStripe(
    token: string,
    id: string,
    stripeAccountId?: string,
  ): Promise<StripePlatformConfiguration> {
    return (
      await request<StripePlatformConfiguration>(
        `/plataforma/establecimientos/${id}/stripe/vincular-existente`,
        {
          method: "POST",
          token,
          idempotent: true,
          body: stripeAccountId ? { stripe_account_id: stripeAccountId } : {},
        },
      )
    ).data;
  },

  async getPlatformStripeConfiguration(
    token: string,
    id: string,
  ): Promise<StripePlatformConfiguration | null> {
    return (
      await request<StripePlatformConfiguration | null>(
        `/plataforma/establecimientos/${id}/stripe`,
        { token },
      )
    ).data;
  },

  async cashDayCut(
    token: string,
    date?: string,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return (
      await request<Record<string, unknown>>(
        `/sesiones-caja/cortes${params({ fecha: date })}`,
        { token, signal },
      )
    ).data;
  },

  async cashSessionCut(
    token: string,
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return (
      await request<Record<string, unknown>>(
        `/sesiones-caja/${encodeURIComponent(sessionId)}/corte`,
        { token, signal },
      )
    ).data;
  },

  async accountingReport(
    token: string,
    from: string,
    to: string,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return (
      await request<Record<string, unknown>>(
        `/reportes/contable${params({ desde: from, hasta: to })}`,
        { token, signal },
      )
    ).data;
  },

  /** El mismo reporte contable en CSV (UTF-8 con BOM, listo para Excel). Solo admin. */
  async accountingReportCsv(
    token: string,
    from: string,
    to: string,
  ): Promise<Blob> {
    const response = await fetch(
      `${apiUrl}/reportes/contable${params({ desde: from, hasta: to, formato: "csv" })}`,
      {
        headers: { Accept: "text/csv", Authorization: `Bearer ${token}` },
        cache: "no-store",
      },
    );
    if (!response.ok) {
      const payload = (await response
        .json()
        .catch(() => null)) as ApiErrorEnvelope | null;
      throw new VaiinillaApiError(
        response.status,
        payload?.error ?? {
          code: "HTTP_ERROR",
          message: "No se pudo descargar el reporte.",
        },
      );
    }
    return response.blob();
  },

  /**
   * Pantalla de inventario: insumos con existencia y, desde la migración 205, `permisos`
   * (`puede_editar` de esta sesión y `cocina_edita` del negocio). Un backend anterior no los manda.
   */
  async inventoryOverview(
    token: string,
    includeInactive = false,
  ): Promise<InventoryOverview> {
    return (
      await request<InventoryOverview>(
        `/inventario/insumos${includeInactive ? "?inactivos=true" : ""}`,
        { token },
      )
    ).data;
  },

  /** Edita un insumo: nombre, etiqueta, unidad, mínimo, costo, proveedor o darlo de baja. */
  async updateInventorySupply(
    token: string,
    id: number,
    input: Partial<InventorySupplyInput>,
  ): Promise<InventoryStock> {
    return (
      await request<InventoryStock>(`/inventario/insumos/${id}`, {
        method: "PATCH",
        token,
        idempotent: true,
        body: input,
      })
    ).data;
  },

  /** Conteo físico de varios insumos; cada renglón lleva su UUID. Regresa cuántos no cuadraron. */
  async registerInventoryCount(
    token: string,
    conteos: { id: string; insumo_id: number; cantidad: number }[],
    nota?: string,
  ): Promise<{ con_diferencia: number }> {
    return (
      await request<{ con_diferencia: number }>("/inventario/conteos", {
        method: "POST",
        token,
        body: { conteos, ...(nota?.trim() ? { nota: nota.trim() } : {}) },
      })
    ).data;
  },

  /** Historial de movimientos; sin fechas el servidor da las últimas 24 h. */
  async inventoryMovements(
    token: string,
    query: { desde?: string; hasta?: string; insumoId?: number | null } = {},
  ): Promise<InventoryMovement[]> {
    const params = new URLSearchParams({ limite: "300" });
    if (query.desde) params.set("desde", query.desde);
    if (query.hasta) params.set("hasta", query.hasta);
    if (query.insumoId) params.set("insumo_id", String(query.insumoId));
    return (
      await request<{ movimientos: InventoryMovement[] }>(
        `/inventario/movimientos?${params}`,
        { token },
      )
    ).data.movimientos;
  },

  /** Reporte por periodo (admin y caja). */
  async inventoryReport(
    token: string,
    query: { desde?: string; hasta?: string } = {},
  ): Promise<InventoryReport> {
    const params = new URLSearchParams();
    if (query.desde) params.set("desde", query.desde);
    if (query.hasta) params.set("hasta", query.hasta);
    const qs = params.toString();
    return (
      await request<InventoryReport>(
        `/inventario/reporte${qs ? `?${qs}` : ""}`,
        { token },
      )
    ).data;
  },

  /** El asistente de inventario contesta con lo que hay, lo que se acaba y lo que falta. */
  async inventoryAssistant(
    token: string,
    mensajes: { rol: "personal" | "asistente"; texto: string }[],
  ): Promise<InventoryAssistantReply> {
    return (
      await request<InventoryAssistantReply>("/inventario/asistente", {
        method: "POST",
        token,
        body: { mensajes },
      })
    ).data;
  },

  /** Los productos que gastan un insumo. */
  async supplyProducts(
    token: string,
    supplyId: number,
  ): Promise<SupplyProductLink[]> {
    return (
      await request<SupplyProductLink[]>(
        `/inventario/insumos/${supplyId}/productos`,
        { token },
      )
    ).data;
  },

  /** El insumo queda exactamente en esos productos, con lo que gasta cada uno. */
  async saveSupplyProducts(
    token: string,
    supplyId: number,
    productos: { producto_id: number; cantidad: number }[],
  ): Promise<SupplyProductLink[]> {
    return (
      await request<SupplyProductLink[]>(
        `/inventario/insumos/${supplyId}/productos`,
        {
          method: "PUT",
          token,
          idempotent: true,
          body: { productos, categorias: [] },
        },
      )
    ).data;
  },

  /** Solo admin: deja o no a Cocina editar el inventario (`cocina_edita_inventario`, migración 205). */
  async setInventoryKitchenPermission(
    token: string,
    allow: boolean,
  ): Promise<{ cocina_edita: boolean }> {
    return (
      await request<{ cocina_edita: boolean }>("/inventario/permisos", {
        method: "PATCH",
        token,
        body: { cocina_edita: allow },
      })
    ).data;
  },

  /** Aprobación de tarjeta del negocio, con su historial reciente (solo Super Admin). */
  async platformCardApproval(
    token: string,
    id: string,
  ): Promise<PlatformCardApproval> {
    return (
      await request<PlatformCardApproval>(
        `/plataforma/establecimientos/${id}/stripe/aprobacion`,
        { token },
      )
    ).data;
  },

  /**
   * Aprobar (solo cafeterías) o revocar la tarjeta. No prende la tarjeta: después la activa el
   * dueño. Revocar la apaga. El motivo es obligatorio y queda en el historial. Un reintento del
   * mismo intento debe mandar la misma `idempotencyKey`.
   */
  async decidePlatformCardApproval(
    token: string,
    id: string,
    decision: "aprobar" | "revocar",
    motivo: string,
    idempotencyKey: string,
  ): Promise<PlatformCardApprovalDecision> {
    const path = `/plataforma/establecimientos/${id}/stripe/aprobacion${decision === "revocar" ? "/revocar" : ""}`;
    return (
      await request<PlatformCardApprovalDecision>(path, {
        method: "POST",
        token,
        idempotencyKey,
        body: { motivo },
      })
    ).data;
  },

  async configurePlatformStripe(
    token: string,
    id: string,
    stripeEnabled: boolean,
    idempotencyKey: string,
  ): Promise<StripePlatformConfiguration> {
    return (
      await request<StripePlatformConfiguration>(
        `/plataforma/establecimientos/${id}/stripe/configuracion`,
        {
          method: "PATCH",
          token,
          idempotencyKey,
          body: { stripe_enabled: stripeEnabled },
        },
      )
    ).data;
  },

  /** Acceso del dueño de la plataforma a la sección Villo (204 = permitido). */
  async villoOwnerAccess(token: string | null | undefined): Promise<void> {
    await request<void>("/villo/owner/acceso", {
      token: token ?? "",
      expectedStatus: 204,
    });
  },

  /** Guía en Markdown para el dueño de la plataforma. */
  async villoOwnerGuide(
    token: string | null | undefined,
  ): Promise<{ markdown: string; actualizado_en: string }> {
    return (
      await request<{ markdown: string; actualizado_en: string }>(
        "/villo/owner/guia",
        { token: token ?? "" },
      )
    ).data;
  },
  /** VILLO del negocio (rol admin, token de contexto del negocio). Nunca trae tokens. */
  async listVilloDevices(token: string): Promise<VilloDevice[]> {
    return (await request<VilloDevice[]>("/villo/dispositivos", { token }))
      .data;
  },

  async createVilloDevice(
    token: string,
    input: { nombre: string; espacio_id?: number | null },
  ): Promise<VilloDevice> {
    return (
      await request<VilloDevice>("/villo/dispositivos", {
        method: "POST",
        token,
        body: input,
      })
    ).data;
  },

  async updateVilloDevice(
    token: string,
    id: string,
    input: VilloDeviceUpdateInput,
  ): Promise<VilloDevice> {
    return (
      await request<VilloDevice>(
        `/villo/dispositivos/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          token,
          body: input,
        },
      )
    ).data;
  },

  /** Token nuevo en claro, una sola vez (no-store). Invalida el anterior. No lo guardes. */
  async issueVilloDeviceToken(
    token: string,
    id: string,
  ): Promise<VilloDeviceTokenIssued> {
    return (
      await request<VilloDeviceTokenIssued>(
        `/villo/dispositivos/${encodeURIComponent(id)}/token`,
        { method: "POST", token, cache: "no-store" },
      )
    ).data;
  },

  async revokeVilloDevice(
    token: string,
    id: string,
    motivo?: string,
  ): Promise<VilloDevice> {
    return (
      await request<VilloDevice>(
        `/villo/dispositivos/${encodeURIComponent(id)}/revocar`,
        {
          method: "POST",
          token,
          body: motivo ? { motivo } : {},
        },
      )
    ).data;
  },

  async listVilloDeviceAlerts(
    token: string,
    id: string,
  ): Promise<VilloDeviceAlert[]> {
    return (
      await request<VilloDeviceAlert[]>(
        `/villo/dispositivos/${encodeURIComponent(id)}/alertas`,
        {
          token,
        },
      )
    ).data;
  },

  /** Ajustes del hotel (cualquier rol). `activo: false` si el negocio no es hotel. */
  async hotelSettings(token: string): Promise<HotelSettings> {
    return (await request<HotelSettings>("/hotel/configuracion", { token }))
      .data;
  },

  /** Admin, solo en un hotel. Se mezcla con lo guardado; esta ruta no pide Idempotency-Key. */
  async saveHotelSettings(
    token: string,
    input: HotelSettingsInput,
  ): Promise<HotelSettings> {
    return (
      await request<HotelSettings>("/hotel/configuracion", {
        method: "PUT",
        token,
        body: input,
      })
    ).data;
  },

  /** Resumen del día del hotel (admin). */
  async hotelSummary(token: string): Promise<HotelSummary> {
    return (await request<HotelSummary>("/hotel/resumen", { token })).data;
  },

  /** Habitaciones del hotel; con rol admin trae `qr_url`. */
  async hotelRooms(token: string): Promise<HotelRoom[]> {
    return (await request<HotelRoom[]>("/habitaciones", { token })).data;
  },

  /** Alta en lote (admin, solo hotel). La llave la pone quien llama para reintentar el mismo lote. */
  async createHotelRooms(
    token: string,
    input: HotelRoomBatchInput,
    idempotencyKey: string,
  ): Promise<HotelRoomBatchResult> {
    return (
      await request<HotelRoomBatchResult>("/habitaciones/lote", {
        method: "POST",
        token,
        body: input,
        idempotencyKey,
      })
    ).data;
  },

  // region Hotel: operación diaria del personal (vaiinilla-android ui/hotel/staff)

  /** Llegadas y estancias en casa (cajero o admin); por defecto `en_casa` y `reservada`. */
  async hotelStays(token: string): Promise<HotelStayList> {
    return (await request<HotelStayList>("/estancias", { token })).data;
  },

  /** La cuenta completa de una estancia, con cargos y pedidos (cajero o admin). */
  async hotelStay(token: string, stayId: string): Promise<HotelStay> {
    return (
      await request<HotelStay>(`/estancias/${encodeURIComponent(stayId)}`, {
        token,
      })
    ).data;
  },

  /** Check-in en recepción; devuelve la estancia con el código de 6 dígitos para el huésped. */
  async hotelCheckIn(
    token: string,
    input: HotelCheckInInput,
    idempotencyKey: string,
  ): Promise<HotelStay> {
    return (
      await request<HotelStay>("/estancias", {
        method: "POST",
        token,
        body: input,
        idempotencyKey,
      })
    ).data;
  },

  /** Una reserva que llegó pasa a «en casa» (`reservada → en_casa`). */
  async hotelConfirmArrival(
    token: string,
    stayId: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<HotelStay> {
    return (
      await request<HotelStay>(
        `/estancias/${encodeURIComponent(stayId)}/check-in`,
        {
          method: "POST",
          token,
          body: { version_esperada: expectedVersion },
          idempotencyKey,
        },
      )
    ).data;
  },

  /** Cancela una reserva (`reservada → cancelada`). */
  async hotelCancelStay(
    token: string,
    stayId: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<HotelStay> {
    return (
      await request<HotelStay>(
        `/estancias/${encodeURIComponent(stayId)}/cancelaciones`,
        {
          method: "POST",
          token,
          body: { version_esperada: expectedVersion },
          idempotencyKey,
        },
      )
    ).data;
  },

  /** Cargo manual a la cuenta (minibar, spa, salida tardía u otro). */
  async hotelAddCharge(
    token: string,
    stayId: string,
    input: HotelChargeInput,
    idempotencyKey: string,
  ): Promise<HotelStay> {
    return (
      await request<HotelStay>(
        `/estancias/${encodeURIComponent(stayId)}/cargos`,
        { method: "POST", token, body: input, idempotencyKey },
      )
    ).data;
  },

  /** Cierra la cuenta con la forma de pago con la que el huésped pagó en recepción. */
  async hotelCheckout(
    token: string,
    stayId: string,
    input: HotelCheckoutInput,
    idempotencyKey: string,
  ): Promise<HotelStay> {
    return (
      await request<HotelStay>(
        `/estancias/${encodeURIComponent(stayId)}/checkout`,
        { method: "POST", token, body: input, idempotencyKey },
      )
    ).data;
  },

  /** Solicitudes abiertas de los huéspedes (`pendiente` y `tomada`). */
  async hotelRequests(token: string): Promise<HotelRequest[]> {
    return (await request<HotelRequest[]>("/solicitudes-hotel", { token }))
      .data;
  },

  /** Tomar o resolver una solicitud; el servidor compara la versión (409 si alguien más ya la movió). */
  async hotelRequestTransition(
    token: string,
    requestId: string,
    action: "tomar" | "resolver",
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<HotelRequest> {
    return (
      await request<HotelRequest>(
        `/solicitudes-hotel/${encodeURIComponent(requestId)}/transiciones`,
        {
          method: "POST",
          token,
          body: { accion: action, version_esperada: expectedVersion },
          idempotencyKey,
        },
      )
    ).data;
  },

  /** Marca una habitación vacía como lista o por limpiar (mesero o admin). */
  async hotelSetCleaning(
    token: string,
    roomId: number,
    cleaning: "lista" | "por_limpiar",
    idempotencyKey: string,
  ): Promise<{ id: number; nombre: string; limpieza: string }> {
    return (
      await request<{ id: number; nombre: string; limpieza: string }>(
        `/habitaciones/${roomId}/limpieza`,
        {
          method: "POST",
          token,
          body: { limpieza: cleaning },
          idempotencyKey,
        },
      )
    ).data;
  },

  // endregion

  /** Busca clientes del negocio por nombre o identificador (cajero o admin). `q` de 2 a 80 letras. */
  async searchWalletClients(
    token: string,
    query: string,
    signal?: AbortSignal,
  ): Promise<WalletClient[]> {
    return (
      await request<WalletClient[]>(
        `/wallets/clientes${params({ q: query.trim() })}`,
        { token, signal },
      )
    ).data;
  },

  /** Saldo y movimientos de un cliente (cajero o admin). `cursor` sale de `meta.cursor` de la página anterior. */
  async walletClientDetail(
    token: string,
    userId: string,
    options: { limit?: number; cursor?: string } = {},
  ): Promise<{ data: WalletClientDetail; cursor: string | null }> {
    const response = await request<WalletClientDetail>(
      `/wallets/${encodeURIComponent(userId)}${params({ limit: options.limit, cursor: options.cursor })}`,
      { token },
    );
    return { data: response.data, cursor: response.meta?.cursor || null };
  },

  /**
   * Recarga en efectivo (solo cajero, con Caja abierta). La llave la pone quien llama y la guarda
   * antes de mandar: si se pierde la respuesta, reintentar con la misma no abona dos veces.
   */
  async rechargeWalletCash(
    token: string,
    userId: string,
    amount: string,
    idempotencyKey: string,
  ): Promise<WalletCashRecharge> {
    return (
      await request<WalletCashRecharge>(
        `/wallets/${encodeURIComponent(userId)}/recargas-efectivo`,
        {
          method: "POST",
          token,
          body: { monto: amount },
          idempotencyKey,
        },
      )
    ).data;
  },

  /** Ajuste manual de cartera con auditoría (rol admin). */
  async adjustWallet(
    token: string,
    userId: string,
    input: { monto: string; bucket: "pagada" | "pendiente"; motivo: string },
    idempotencyKey: string,
  ): Promise<import("../types/api").WalletAdjustment> {
    return (
      await request<import("../types/api").WalletAdjustment>(
        `/wallets/${encodeURIComponent(userId)}/ajustes`,
        {
          method: "POST",
          token,
          body: input,
          idempotencyKey,
        },
      )
    ).data;
  },

  // region Reparto y encargos (admin y cajero, docs/reposteria-domicilio.md del back).

  /** Pedidos a domicilio y encargos por día de entrega. Rango de 0 a 60 días. */
  async homeAgenda(
    token: string,
    from: string,
    to: string,
    signal?: AbortSignal,
  ): Promise<HomeAgendaDay[]> {
    return (
      await request<HomeAgendaDay[]>(
        `/establecimiento/agenda${params({ desde: from, hasta: to })}`,
        { token, signal },
      )
    ).data;
  },

  /**
   * Aceptar, rechazar, mandar, entregar o cobrar en la puerta. Responde el pedido como quedó. La
   * llave la pone quien llama: reintentar con la misma tras perder la respuesta no lo repite.
   */
  async homeOrderAction(
    token: string,
    orderId: string,
    path:
      | "aceptar"
      | "rechazar"
      | "en-camino"
      | "entregar-domicilio"
      | "cobrar-entrega",
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<HomeOrder> {
    return (
      await request<HomeOrder>(
        `/pedidos/${encodeURIComponent(orderId)}/${path}`,
        { method: "POST", token, body, idempotencyKey },
      )
    ).data;
  },

  /** El negocio cancela un pedido aceptado que aún no se entrega; lo pagado se devuelve. */
  async cancelHomeOrder(
    token: string,
    orderId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/pedidos/${encodeURIComponent(orderId)}/cancelaciones`, {
      method: "POST",
      token,
      body,
      idempotencyKey,
    });
  },

  // endregion

  // region Escuela (admin). Cada cambio lleva la llave que pone quien llama, para reintentar sin duplicar.

  /** Código para unirse y reglas de la escuela; devuelve la configuración completa del negocio. */
  async saveSchoolSettings(
    token: string,
    input: SchoolSettingsInput,
    idempotencyKey: string,
  ): Promise<BusinessSettings> {
    return (
      await request<BusinessSettings>("/establecimiento/configuracion", {
        method: "PATCH",
        token,
        body: input,
        idempotencyKey,
      })
    ).data;
  },

  /** Sin rango, de hoy al último día que se aparta; siempre trae el "hoy" de la escuela. */
  async schoolMenuDays(
    token: string,
    range?: { desde: string; hasta: string },
  ): Promise<SchoolMenuDays> {
    return (
      await request<SchoolMenuDays>(`/menu-dias${range ? params(range) : ""}`, {
        token,
      })
    ).data;
  },

  /** Lista vacía: ese día se vende todo el menú. */
  async saveSchoolMenuDay(
    token: string,
    fecha: string,
    productIds: number[],
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/menu-dias/${fecha}`, {
      method: "PUT",
      token,
      body: { producto_ids: productIds },
      idempotencyKey,
    });
  },

  /** Cancela lo apartado de ese día y regresa el saldo. */
  async closeSchoolDay(
    token: string,
    fecha: string,
    motivo: string,
    idempotencyKey: string,
  ): Promise<SchoolDayClosure> {
    return (
      await request<SchoolDayClosure>(`/menu-dias/${fecha}/sin-servicio`, {
        method: "PUT",
        token,
        body: { motivo },
        idempotencyKey,
      })
    ).data;
  },

  async reopenSchoolDay(
    token: string,
    fecha: string,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/menu-dias/${fecha}/sin-servicio`, {
      method: "DELETE",
      token,
      idempotencyKey,
    });
  },

  async schoolReservedDay(
    token: string,
    fecha: string,
  ): Promise<SchoolReservedDay> {
    return (
      await request<SchoolReservedDay>(`/menu-dias/${fecha}/apartados`, {
        token,
      })
    ).data;
  },

  async schoolRoster(token: string): Promise<SchoolRoster> {
    return (await request<SchoolRoster>("/padron", { token })).data;
  },

  /** Reemplaza el padrón completo; vacío lo quita. */
  async saveSchoolRoster(
    token: string,
    alumnos: SchoolRosterStudent[],
    idempotencyKey: string,
  ): Promise<{ total: number }> {
    return (
      await request<{ total: number }>("/padron", {
        method: "PUT",
        token,
        body: { alumnos },
        idempotencyKey,
      })
    ).data;
  },

  /** Tutores que esperan a la escuela, del más viejo al más nuevo. */
  async schoolGuardianRequests(
    token: string,
  ): Promise<SchoolGuardianRequest[]> {
    return (
      await request<SchoolGuardianRequest[]>("/solicitudes-tutela", { token })
    ).data;
  },

  async reviewSchoolGuardianRequest(
    token: string,
    tutelaId: string,
    approve: boolean,
    idempotencyKey: string,
  ): Promise<void> {
    await request(
      `/solicitudes-tutela/${tutelaId}/${approve ? "aprobar" : "rechazar"}`,
      { method: "POST", token, body: {}, idempotencyKey },
    );
  },

  /** Quién cuida a los alumnos cuyo nombre o matrícula coincide. */
  async searchSchoolGuardianships(
    token: string,
    query: string,
    signal?: AbortSignal,
  ): Promise<SchoolGuardianship[]> {
    return (
      await request<SchoolGuardianship[]>(
        `/solicitudes-tutela/tutores${params({ q: query })}`,
        { token, signal },
      )
    ).data;
  },

  async removeSchoolGuardianship(
    token: string,
    tutelaId: string,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/solicitudes-tutela/${tutelaId}/quitar`, {
      method: "POST",
      token,
      body: {},
      idempotencyKey,
    });
  },

  async makeSchoolGuardianPrincipal(
    token: string,
    tutelaId: string,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/solicitudes-tutela/${tutelaId}/principal`, {
      method: "POST",
      token,
      body: {},
      idempotencyKey,
    });
  },

  /** Devoluciones de saldo y bajas que esperan a la escuela. */
  async schoolStudentRequests(token: string): Promise<SchoolStudentRequest[]> {
    return (
      await request<SchoolStudentRequest[]>("/solicitudes-alumno", { token })
    ).data;
  },

  async resolveSchoolStudentRequest(
    token: string,
    id: string,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/solicitudes-alumno/${id}/resolver`, {
      method: "POST",
      token,
      body: {},
      idempotencyKey,
    });
  },

  async rejectSchoolStudentRequest(
    token: string,
    id: string,
    motivo: string,
    idempotencyKey: string,
  ): Promise<void> {
    await request(`/solicitudes-alumno/${id}/rechazar`, {
      method: "POST",
      token,
      body: { motivo },
      idempotencyKey,
    });
  },

  // endregion
};
