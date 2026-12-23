export type OperationalRole =
  "cliente" | "cajero" | "cocina" | "admin" | "mesero";
export type InvitationRole = Exclude<OperationalRole, "cliente">;
export type OrderStatus =
  | "por_cobrar"
  | "cobrado"
  | "preparando"
  | "listo"
  | "entregado"
  | "cancelado"
  | "no_recogido"
  | "expirado";
export type PaymentMethod = "stripe" | "efectivo" | "saldo";
export type OrderDestination = "para_llevar" | "en_espacio";
export type InvitationStatus =
  "pendiente" | "aceptada" | "revocada" | "reemplazada" | "expirada";

export interface ApiEnvelope<T> {
  data: T;
  meta: {
    cursor?: string | null;
    [key: string]: unknown;
  };
  error: null;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorEnvelope {
  data: null;
  meta?: Record<string, unknown>;
  error: ApiErrorBody;
}

export interface SessionAccess {
  membresia_id: string;
  establecimiento: {
    id: string;
    nombre: string;
    slug: string;
  };
  rol: OperationalRole;
  identificador_cliente: string | null;
  estado_establecimiento: "activo" | "suspendido";
  cierre_operativo_disponible: boolean;
}

export interface TenantContextResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  contexto: {
    usuario_id: string;
    membresia_id: string;
    establecimiento_id: string;
    rol: OperationalRole;
    modo_restringido: null | "solo_lectura" | "cierre_operativo";
  };
}

export interface StaffInvitation {
  id: string;
  email: string;
  rol: InvitationRole;
  estado: InvitationStatus;
  expira_en: string;
  creado_en: string;
  reemplaza_invitacion_id: string | null;
  membresia_id: string | null;
}

export interface StaffMembership {
  id: string;
  usuario_id: string;
  nombre: string;
  email: string;
  rol: InvitationRole;
  activo: boolean;
  creado_en: string;
}

export interface InvitationAcceptance {
  invitacion_id: string;
  membresia: {
    id: string;
    establecimiento_id: string;
    rol: InvitationRole;
    activo: boolean;
  };
  aceptada_en: string;
}

/** Lo que el servidor dice del consentimiento de esta cuenta contra las versiones vigentes. */
export interface Reconsentimiento {
  requerido: boolean;
  terminos_version: string;
  privacidad_version: string;
}

export interface LegalVersions {
  terminos_version: string;
  terminos_url: string;
  privacidad_version: string;
  privacidad_url: string;
}

export interface IdentityRegistrationInput {
  nombre: string;
  terminos_version: string;
  privacidad_version: string;
}

export interface IdentityRegistration {
  usuario: {
    id: string;
    nombre: string;
    email: string;
    email_verificado_en: string | null;
  };
  consentimiento: {
    terminos_version: string;
    privacidad_version: string;
    aceptado_en: string;
  };
}

export interface AccountDeletion {
  solicitud_id: string;
  estado: "eliminada";
  eliminada_en: string;
}

export interface CashSession {
  id: string;
  fecha_operativa: string;
  monto_inicial: string;
  monto_final: string | null;
  abierta_en: string;
  cerrada_en: string | null;
  cierre_automatico: boolean;
}

/** Un renglón del cajón (`GET /sesiones-caja/:id/movimientos`). Un cobro llega ya sin el cambio. */
export interface CashDrawerMovement {
  id: string;
  /** apertura, cobro, propina, wallet_recharge, ajuste_entrada o ajuste_salida. */
  tipo: string;
  /** true solo en las salidas: a mano o por una devolución. */
  sale: boolean;
  monto: string;
  motivo: string | null;
  registrado_por: { nombre: string } | null;
  pedido: { id: string; folio: number | null; espacio: string | null } | null;
  devolucion_id: string | null;
  creado_en: string;
}

export interface CashDrawerSummary {
  fondo: string;
  cobros_efectivo: string;
  propinas: string;
  recargas: string;
  entradas: string;
  salidas: string;
  devoluciones_efectivo: string;
  efectivo_esperado: string;
  /** Lo cobrado con terminal en la sesión: no entra al cajón. Un back anterior no lo manda. */
  cobros_tarjeta?: string;
}

export interface CashDrawerReport {
  resumen: CashDrawerSummary;
  movimientos: CashDrawerMovement[];
}

/** El último cierre (`GET /sesiones-caja/ultimo-cierre`): la sesión cerrada con su arqueo. */
export interface CashLastClose extends CashSession {
  efectivo_esperado?: string | null;
  diferencia?: string;
  ventas_efectivo?: string | null;
}

/** «Mi turno» (`GET /reportes/mi-turno`): lo de quien consulta, hoy y de lunes a domingo. */
export interface MyShift {
  hoy: {
    propinas: string;
    entregas: number;
    mesas: number;
    llamadas_atendidas: number;
    /** Minutos promedio entre que llaman al mesero y alguien toma la llamada; null sin llamadas. */
    respuesta_min: string | null;
  };
  semana: { propinas: string; por_dia: { fecha: string; propinas: string }[] };
}

/** Un insumo en el aviso de Cocina (GET /inventario/avisos). */
export interface InventoryAlertSupply {
  id: number;
  nombre: string;
  unidad: string;
  existencia: number | string;
  minimo?: number | string | null;
  consumo_diario?: number | string | null;
  proveedor?: { nombre?: string | null; telefono?: string | null } | null;
}

/** GET /inventario/avisos: lo agotado, lo que no alcanza para mañana y lo bajo el mínimo. */
export interface InventoryAlerts {
  dias_consumo?: number;
  agotados: { id: number; nombre: string; faltan: string[] }[];
  para_manana: InventoryAlertSupply[];
  bajo_minimo: InventoryAlertSupply[];
  total?: number;
}

export interface OperationalStatus {
  recibiendo_pedidos: boolean;
  /** El negocio opera como escuela (padres e hijos): Cocina ve «Para mañana». Un back anterior no lo manda. */
  modo_escuela?: boolean;
  /** Caja pide la prueba del cliente para cobrar lo pedido en la app (migración 225). */
  cobro_requiere_codigo?: boolean;
  local_sin_conexion?: boolean;
  sesion_caja_abierta: boolean;
  caja_en_linea: boolean;
  cocina_en_linea: boolean;
  tiempo_estimado_min: number | null;
  consultado_en: string;
  /** Franjas en las que el negocio recibe pedidos; vacío = sin límite. */
  franjas_pedido?: { desde: string; hasta: string }[];
  /** false = ahora está fuera de esas franjas (por eso no recibe pedidos). */
  dentro_de_franja?: boolean;
  /** false = el personal entrega en el espacio sin pedir el QR. Un backend anterior no lo manda. */
  entrega_requiere_qr?: boolean;
  /** Caja prepara los productos de la estación `caja` y los marca listos. Un backend anterior no lo manda. */
  barra_prepara?: boolean;
  /** false = el negocio no tiene cocina (lo prepara la barra). Un backend anterior no lo manda. */
  tiene_cocina?: boolean;
  /** Qué pide Caja para entregar. Un backend anterior no lo manda. */
  validacion_entrega?: DeliveryValidation;
}

/** Cómo valida Caja la entrega de un pedido para llevar (migración 227 del back). */
export type DeliveryValidation = "qr_o_codigo" | "qr" | "codigo" | "ninguna";

export interface OrderSpace {
  id: number;
  nombre: string;
  tipo: "mesa" | "barra" | "cancha" | "drive_thru" | "asiento";
}

export interface OrderItemOption {
  opcion_id: number;
  nombre: string;
  precio_extra: string;
}

export type PreparationStation = "cocina" | "caja";

export interface OrderItem {
  id: number;
  producto_id: number;
  nombre_producto: string;
  estacion_preparacion: PreparationStation;
  cantidad: number;
  precio_digital_unitario: string;
  subtotal: string;
  opciones: OrderItemOption[];
  /** Instrucciones o comentarios especiales del artículo. */
  notas?: string | null;
  /** Rechazo por artículo: ya no cuenta en el total. */
  rechazo?: { motivo: string; monto: string } | null;
}

export interface OrderLine {
  id: number;
  nombre: string;
  express: boolean;
}

export interface OrderDetail {
  id: string;
  folio: number;
  fecha_operativa: string;
  estado: OrderStatus;
  metodo_pago: PaymentMethod;
  destino: OrderDestination;
  /** Contexto de la sesión de mesa a la que pertenece el pedido. */
  sesion_espacio_id?: string | null;
  sesion_espacio_estado?: "abierta" | "cerrada" | null;
  espacio: OrderSpace | null;
  /** Dónde se forma el cliente para recogerlo (migración 222). Sin el back nuevo no viene. */
  fila?: OrderLine | null;
  subtotal: string;
  ahorro_combinado: string;
  cashback_otorgado: string;
  total: string;
  /** Dónde nació el pedido: la app del cliente, el mostrador o una tablet VILLO. Un back anterior no lo manda. */
  origen?: "app" | "mostrador" | "villo" | null;
  /** Importes oficiales derivados en backend del ledger de pagos y reembolsos. */
  monto_pagado?: string;
  saldo_pendiente?: string;
  /** Cuenta diferida: se liquida desde la cuenta de mesa, no por pedido. */
  pago_diferido?: boolean;
  pago_pendiente?: boolean;
  version: number;
  creado_en: string;
  actualizado_en: string;
  notas_cocina: string | null;
  usuario: {
    nombre: string;
    matricula: string | null;
  } | null;
  items: OrderItem[];
  vence_operacion_en?: string | null;
  motivo_pendiente_operativo?: "caja_inactiva" | "cocina_inactiva" | null;
  /** Drive-thru: cuándo el cliente avisó que llegó por su pedido; null si no ha avisado. */
  llegada_en?: string | null;
  /** Cuándo entró el dinero; null mientras sigue por cobrar. Un back anterior no lo manda. */
  cobrado_en?: string | null;
  /** Encargos y pedidos de la semana: día (YYYY-MM-DD) y franja ("13:00-14:00") de entrega. */
  fecha_entrega?: string | null;
  franja_entrega?: string | null;
  /** Cuándo quedó listo: a esa hora le llegó el aviso al cliente. */
  listo_en?: string | null;
  /** Con la barra preparando, las estaciones que todavía no sellan su parte. */
  estaciones_pendientes?: PreparationStation[];
  /** «Pasa por él»: el cliente recoge en la barra aunque pidió desde una mesa. */
  recoge_en_barra?: boolean;
  /** Compra sin cuenta: pedido de un invitado (solo dio su nombre). */
  invitado?: boolean;
}

export interface CashPaymentResult {
  pedido: OrderDetail;
  monto_recibido: string;
  cambio: string;
}

/**
 * Pedido a domicilio o encargo (vaiinilla_back docs/reposteria-domicilio.md). Suma dos estados
 * que el resto de la web no conoce (`por_aceptar` y `en_camino`); por eso no se agregan a
 * OrderStatus, que tiene mapas exhaustivos en otras pantallas.
 */
export type HomeOrderStatus = OrderStatus | "por_aceptar" | "en_camino";

export interface HomeOrderDelivery {
  direccion: string;
  referencia: string | null;
  telefono: string | null;
  lat: number | null;
  lng: number | null;
}

export interface HomeOrder extends Omit<OrderDetail, "estado" | "destino"> {
  estado: HomeOrderStatus;
  destino: OrderDestination | "a_domicilio";
  fecha_entrega?: string | null;
  franja_entrega?: string | null;
  /** Solo a domicilio y nunca para Cocina. */
  entrega?: HomeOrderDelivery | null;
  costo_envio?: string;
  anticipo?: string | null;
  /** Lo que falta cobrar en la puerta; "0.00" si nada. */
  por_cobrar_al_entregar?: string;
  cobrado_al_entregar?: {
    metodo: "efectivo" | "transferencia";
    en: string;
  } | null;
  aceptar_antes_de?: string | null;
  pagar_antes_de?: string | null;
  repartidor_nombre?: string | null;
  en_camino_en?: string | null;
}

/** GET /establecimiento/agenda: los pedidos de cada día de entrega. */
export interface HomeAgendaDay {
  fecha: string;
  pedidos: HomeOrder[];
}

/** POST /pedidos/:id/pagos-mixtos (vaiinilla_back#211). */
export interface MixedPaymentResult {
  pago: { metodo_pago: "efectivo" | "terminal"; monto: string };
  restante: string;
  liquidada: boolean;
  pedido: OrderDetail;
}

/** Pedido que registra el staff (POST /pedidos con rol mesero, cajero o admin). Solo efectivo. */
export interface StaffOrderInput {
  metodo_pago: "efectivo";
  destino: OrderDestination;
  espacio_id: number | null;
  items: Array<{ producto_id: number; cantidad: number; opcion_ids: number[] }>;
  nombre_cliente?: string;
  pago_diferido?: boolean;
  cobrar_ahora?: true;
  monto_recibido?: string;
  /** Pedido tomado sin internet (migración 161). `sesion_caja_id` solo cuando Caja ya cobró. */
  sin_conexion?: {
    id: string;
    sesion_caja_id?: string;
    capturado_en: string;
    folio_local: string;
  };
}

export interface OperationalSettings {
  permite_pago_al_final: boolean;
  entrega_requiere_qr: boolean;
}

/** Qué pasó con el cobro al instante: cobrado (con su cambio) o pendiente, con el motivo. */
export type StaffOrderCharge =
  | { estado: "cobrado"; monto_recibido: string; cambio: string }
  | { estado: "pendiente"; codigo: string; mensaje: string };

/** Pedido creado por staff. `cobro` solo viene cuando se pidió cobrar al instante. */
export interface StaffOrderResult extends OrderDetail {
  cobro?: StaffOrderCharge;
}

export interface PlatformContextResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  autoridad: {
    id: string;
    rol: "superadmin";
  };
}

export interface PlatformSummary {
  establecimientos_activos: number;
  establecimientos_suspendidos: number;
  invitaciones_pendientes: number;
  calculado_en: string;
}

export interface AnalyticsPeriod {
  desde: string;
  hasta: string;
}

export interface AnalyticsSummary {
  ventas_totales: string;
  pedidos: number;
  ticket_promedio: string;
  productos_vendidos: number;
  recargas: string;
  compras_saldo?: string;
  cashback_otorgado?: string;
  /** Propinas del periodo: del negocio, fuera de ventas y sin comisión. */
  propinas?: string;
  cancelaciones_wallet?: string;
  pedidos_cancelados?: number;
  comisiones: string;
  ventas_brutas_stripe?: string;
  costo_procesamiento_stripe?: string;
  impuesto_stripe?: string;
  comision_vaiinilla?: string;
  deducciones_totales?: string;
  neto_establecimiento?: string;
  ingreso_vaiinilla?: string;
  diferencia_estimado_real?: string;
}

export interface StripeFinancialAnalytics {
  ventas_brutas: string;
  costo_procesamiento: string;
  impuesto: string;
  comision_vaiinilla: string;
  deducciones_totales: string;
  neto_establecimiento: string;
  saldo_disponible_en_stripe: string | null;
  saldo_pendiente_en_stripe: string | null;
  saldo_total_en_stripe: string | null;
  saldo_pendiente_periodo_estimado: string;
  saldo_fuente:
    | "stripe_balance"
    | "stripe_disabled"
    | "account_unavailable"
    | "currency_unavailable"
    | "stripe_unavailable";
  payout_enviado_banco: string;
  diferencia_estimado_real: string;
  conciliaciones_pendientes: number;
}

export type WalletMovementType =
  "recarga_efectivo" | "compra" | "cashback" | "cancelacion" | "ajuste";

export interface WalletMovementMetric {
  tipo: WalletMovementType;
  monto: string;
  operaciones: number;
}

export interface WalletReconciliationMetric {
  wallets_revisadas: number;
  alertas: number;
}

export interface WalletAnalytics {
  movimientos: WalletMovementMetric[];
  conciliacion: WalletReconciliationMetric;
}

export interface CashbackRule {
  id: string;
  nombre: string;
  porcentaje: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  dias_activos: number[] | null;
  vigencia_inicio: string | null;
  vigencia_fin: string | null;
  activa: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface CashbackRuleInput {
  nombre: string;
  porcentaje: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  dias_activos: number[] | null;
  vigencia_inicio: string | null;
  vigencia_fin: string | null;
  activa: boolean;
}

export interface DailySalesMetric {
  fecha: string;
  ventas: string;
  pedidos: number;
}

export interface PaymentMethodMetric {
  metodo: PaymentMethod;
  ventas: string;
  pedidos: number;
}

export interface OrderStatusMetric {
  estado: OrderStatus;
  pedidos: number;
}

export interface ProductMetric {
  producto_id: number;
  nombre: string;
  cantidad: number;
}

export interface TenantAnalytics {
  periodo: AnalyticsPeriod;
  resumen: AnalyticsSummary;
  ventas_por_dia: DailySalesMetric[];
  metodos_pago: PaymentMethodMetric[];
  pedidos_por_estado: OrderStatusMetric[];
  productos: ProductMetric[];
  wallet?: WalletAnalytics;
  stripe?: StripeFinancialAnalytics;
  calculado_en: string;
}

export interface PlatformOperationMetrics {
  establecimientos_activos: number;
  establecimientos_suspendidos: number;
  invitaciones_pendientes: number;
  sesiones_caja_abiertas: number;
  establecimientos_recibiendo: number;
  establecimientos_sin_operacion: number;
}

export interface PlatformEstablishmentMetric {
  id: string;
  nombre: string;
  slug: string;
  estado: "activo" | "suspendido";
  ventas: string;
  pedidos: number;
  ticket_promedio: string;
  sesion_caja_abierta: boolean;
  recibiendo_pedidos: boolean;
}

export interface PlatformAnalytics extends TenantAnalytics {
  operacion: PlatformOperationMetrics;
  establecimientos: PlatformEstablishmentMetric[];
}

export type SpaceType = "mesa" | "barra" | "cancha" | "drive_thru" | "asiento";

/** Resultado de crear espacios numerados en lote. */
export interface SpaceBatchResult {
  tipo: SpaceType;
  solicitados: number;
  creados: number;
  omitidos: string[];
}

export interface ManagedSpace {
  id: number;
  nombre: string;
  tipo: SpaceType;
  activo: boolean;
  qr_url: string;
  /** Código corto (4 dígitos) que se imprime junto al QR. Un backend anterior no lo manda. */
  codigo?: string | null;
  /** Precio por hora para rentar la cancha ("300.00"); null = no se renta. */
  precio_hora: string | null;
  /** Ficha que ven los clientes antes de rentar. Opcional: un backend anterior no la manda. */
  descripcion?: string | null;
  imagen_url?: string | null;
  caracteristicas?: string[];
  /** Cuántos caben (en un boliche, jugadores por pista, de 1 a 99); null = sin tope propio. Un backend anterior no lo manda. */
  capacidad?: number | null;
}

export interface SpaceUpdateInput {
  nombre?: string;
  tipo?: SpaceType;
  activo?: boolean;
  precio_hora?: string | null;
  /** De 1 a 99, o null para quitarla. */
  capacidad?: number | null;
  descripcion?: string | null;
  caracteristicas?: string[];
}

/** Video del local: enlace https que la página del negocio muestra a los clientes. */
export interface StoreVideo {
  titulo: string;
  url: string;
}

/** Cómo funciona el negocio (guía "Flujo de mi tienda"). Solo la administración. */
export type AssistantMode = "ambos" | "personal" | "ninguno";

export interface BusinessSettings {
  tipo: string;
  pausa_sin_conexion?: boolean;
  entrega_requiere_qr: boolean;
  permite_pago_al_final: boolean;
  /** Disponibilidad del asistente; null cuando la migración de IA aún no está instalada. */
  asistente_modo: AssistantMode | null;
  /** Si el negocio permite recargas y compras con saldo / wallet. */
  permite_saldo?: boolean;
  gracia_liberacion_min: number;
  /** Un backend anterior no lo manda: se toma como sin límite de horario. */
  franjas_pedido?: { desde: string; hasta: string }[];
  /** Aparece en el directorio público de Vaiinilla (oculto por defecto). */
  visible_en_directorio?: boolean;
  /** Enlace al menú de la tienda, para su QR general. Solo lectura. */
  tienda_url?: string | null;
  /** Videos del local (hasta 5). Un backend anterior no lo manda: se toma como lista vacía. */
  videos_local?: StoreVideo[];
  /** Foto del lugar (Mis pedidos en la app). Se cambia con su propia ruta. Un backend anterior no la manda. */
  imagen_url?: string | null;
  /** Logo del negocio (carrito y seguimiento en la app). Se cambia con su propia ruta. */
  logo_url?: string | null;
  tipos_disponibles: string[];
  /** Sin «pedir sin cuenta» en este negocio (migración 228). null o ausente: el back no la tiene. */
  cuenta_obligatoria?: boolean | null;
  /** Aviso en Inicio de pedidos pagados sin entregar (migración 228). null o ausente: el back no lo tiene. */
  alerta_retraso_activa?: boolean | null;
  /** Minutos para avisar de un pedido sin nada de cocina (1 a 120, 2 por defecto). */
  alerta_retraso_sin_cocina_min?: number | null;
  /** Minutos para avisar de un pedido con algo de cocina (1 a 240, 5 por defecto). */
  alerta_retraso_cocina_min?: number | null;
  /** Caja pide el QR, el código o la credencial del cliente para cobrar lo pedido en la app (migración 225). Un back anterior no lo manda. */
  cobro_requiere_codigo?: boolean;
  /** Padres e hijos: solo con true se muestra el admin de Escuela. Un backend anterior no lo manda. */
  modo_escuela?: boolean;
  /** Código de 6 caracteres para unirse a la escuela; null sin código. */
  codigo_union?: string | null;
  union_requiere_codigo?: boolean;
  tutores_requieren_aprobacion?: boolean;
  /** Montos como "50.00". */
  recarga_minima?: string | null;
  recarga_maxima?: string | null;
  dias_adelanto_pedido?: number;
  /** "HH:MM" o null (sin hora). */
  hora_corte_pedido?: string | null;
  hora_corte_cancelacion?: string | null;
  /** Operación de Caja y Cocina. */
  barra_prepara?: boolean;
  /** false = sin cocina: lo prepara la barra. Un backend anterior no lo manda. */
  tiene_cocina?: boolean;
  /** Cómo valida Caja la entrega. Un backend anterior no lo manda. */
  validacion_entrega?: DeliveryValidation;
  /** Vaiinilla fijó el tipo de negocio: no se puede cambiar aquí. Un backend anterior no lo manda. */
  tipo_bloqueado?: boolean;
  caja_entrega_en_espacio?: boolean;
  entrega_en_espacio?: "mesa" | "barra" | "ambas";
  cocina_prepara_sin_cobrar?: boolean;
  permite_pago_en_caja?: boolean;
  fondo_sugerido?: string | null;
  hora_inicio_dia?: string;
  /** Reparto a domicilio y encargos con fecha. */
  reparto_activo?: boolean;
  reparto_costo?: string | null;
  reparto_minimo?: string | null;
  reparto_radio_km?: string | null;
  permite_contra_entrega?: boolean;
  encargos_requieren_aceptar?: boolean;
  encargos_minutos_aceptar?: number | null;
  anticipo_porcentaje?: number | null;
  datos_transferencia?: string | null;
  telefono_contacto?: string | null;
  /** Filas para recoger (migración 222). Un backend anterior no los manda. */
  reparto_filas?: "lugar" | "turno" | null;
  fila_express_espacio_id?: number | null;
  fila_express_hora_corte?: string | null;
}

export interface LineCounts {
  por_cobrar: number;
  en_preparacion: number;
  listos: number;
  entregados: number;
  no_recogidos: number;
}

export interface LiveLine extends LineCounts {
  id: number;
  nombre: string;
  express: boolean;
}

export interface LiveStaffRow {
  usuario_id: string;
  rol: "cajero" | "mesero" | "cocina";
  nombre: string | null;
  entregados: number;
  listos: number;
  no_recogidos: number;
  ultimo_movimiento: string | null;
}

/** GET /reportes/filas-en-vivo. */
export interface LinesLiveBoard {
  fecha_operativa: string;
  reparto_filas: "lugar" | "turno";
  antes_del_corte: boolean;
  filas: LiveLine[];
  sin_fila: LineCounts;
  personal: LiveStaffRow[];
}

export interface WalletAdjustment {
  usuario_id: string;
  movimiento_id: string;
  saldo_nuevo: string;
  motivo: string;
}

export interface StaffShiftRow {
  usuario_id: string;
  nombre?: string | null;
  rol?: string | null;
  /** Pedidos que entregó hoy. */
  entregas?: number;
  /** Mesas distintas que atendió. */
  mesas?: number;
  /** "12.50" */
  propinas?: string;
  llamadas_atendidas?: number;
  /** Minutos promedio en tomar una llamada de mesa; null sin llamadas. */
  respuesta_min?: string | null;
  [key: string]: unknown;
}

export interface StaffShiftsReport {
  personal: StaffShiftRow[];
}

export interface ConfigTransitionPreflight {
  permitido: boolean;
  /** Motivos del contrato (OPERATIONS_IN_FLIGHT, HOTEL_TYPE_LOCKED…). */
  reason_codes?: string[];
  /** Lo que está abierto y bloquea el cambio, con su mensaje y cuántos hay. */
  bloqueos?: {
    code: string;
    count: number;
    blocking: boolean;
    message: string;
  }[];
  advertencias?: { codigo?: string; mensaje?: string }[];
  /** Hay que mandarla al aplicar (`version_esperada`). */
  version_actual?: number;
  [key: string]: unknown;
}

export interface PlatformVilloDevice {
  id: string;
  nombre?: string | null;
  establecimiento_id?: string | null;
  establecimiento_nombre?: string | null;
  estado?: string | null;
  ultimo_latido_en?: string | null;
  [key: string]: unknown;
}

export interface PlatformAuthority {
  es_autoridad?: boolean;
  requiere_totp?: boolean;
  [key: string]: unknown;
}

/** Las dos imágenes del negocio que sube su administración. */
export type StoreImageKind = "logo" | "foto";

export type BusinessSettingsInput = Partial<
  Omit<
    BusinessSettings,
    | "tipos_disponibles"
    | "tienda_url"
    | "imagen_url"
    | "logo_url"
    | "asistente_modo"
  >
> & { asistente_modo?: AssistantMode };

/** Un mensaje de la plática con el asistente de la tienda (POST /establecimiento/asistente). */
export interface StoreAssistantMessage {
  rol: "dueno" | "asistente";
  texto: string;
}

/** Un Excel (.xlsx) que el dueño mandó en la plática; viaja completo en cada mensaje. */
export interface StoreAssistantFile {
  /** excel1, excel2 o excel3: es el token que va en el texto como [excel1]. */
  id: string;
  nombre: string;
  /** El .xlsx en base64. */
  contenido: string;
}

/**
 * Lo que propone el asistente. `cambios` va con PATCH /establecimiento/configuracion; las demás
 * secciones (mesas, menú, personal, inventario, reservas…) tienen cada una su ruta y hoy las
 * aplican las apps de Android e iOS.
 */
export interface StoreAssistantProposal {
  cambios?: BusinessSettingsInput;
  motivos?: Record<string, string>;
  [seccion: string]: unknown;
}

export interface StoreAssistantReply {
  mensaje: string;
  opciones?: string[];
  propuesta?: StoreAssistantProposal | null;
  /** La propuesta va por partes: al aceptarla, «Sigue con lo demás» trae el resto. */
  sigue?: boolean;
  /** Mensajes que caben todavía en la plática (el tope es 60). */
  quedan_mensajes?: number;
}

export type InventoryUnit =
  "pieza" | "ml" | "l" | "g" | "kg" | "oz" | "botella" | "porcion";

/** Un insumo del inventario (GET /inventario/insumos); solo lo que usa la web. */
export interface InventorySupply {
  id: number;
  nombre: string;
  unidad: InventoryUnit;
  activo?: boolean;
}

/** Permisos de inventario de la sesión (migración 205). */
export interface InventoryPermissions {
  puede_editar: boolean;
  cocina_edita: boolean;
}

/** Insumo con existencia, como lo lista GET /inventario/insumos. */
export interface InventoryStock extends InventorySupply {
  existencia?: number | null;
  minimo?: number | null;
  bajo_minimo?: boolean;
  categoria?: string | null;
  costo_unitario?: number | null;
  /** Existencia por costo. */
  valor?: number | null;
  proveedor_nombre?: string | null;
  proveedor_telefono?: string | null;
  /** Cuántos productos lo gastan (sus recetas). */
  productos_que_lo_usan?: number;
}

/** GET /inventario/insumos completo; `permisos` falta si el backend no tiene la 205. */
export interface InventoryOverview {
  insumos: InventoryStock[];
  permisos?: InventoryPermissions;
  resumen?: { total?: number; bajo_minimo?: number; valor_total?: number };
}

export interface InventorySupplyInput {
  nombre: string;
  unidad: InventoryUnit;
  minimo: number;
  costo_unitario?: number;
  existencia_inicial?: number;
  /** "" la borra. */
  categoria?: string;
  proveedor_nombre?: string;
  proveedor_telefono?: string;
  activo?: boolean;
}

export interface InventoryMovementInput {
  /** UUID; el mismo en un reintento para que el servidor no lo registre dos veces. */
  id: string;
  insumo_id: number;
  tipo: "entrada" | "merma" | "conteo" | "ajuste";
  cantidad: number;
  costo_unitario?: number;
  nota?: string;
}

export interface InventoryProduct {
  id: number;
  nombre: string;
  categoria?: string;
}

/** Un renglón del historial (GET /inventario/movimientos). */
export interface InventoryMovement {
  id: string;
  insumo_id: number;
  insumo: string;
  unidad: InventoryUnit;
  /** venta, cancelacion, entrada, merma, conteo, ajuste o inicial. */
  tipo: string;
  cantidad: number;
  existencia_resultante: number;
  existencia_esperada: number | null;
  nota: string | null;
  folio: number | null;
  registrado_por: string | null;
  creado_en: string;
}

/** GET /inventario/reporte: lo que pasó con cada insumo en el periodo. */
export interface InventoryReport {
  desde: string;
  hasta: string;
  insumos: {
    id: number;
    nombre: string;
    unidad: InventoryUnit;
    inicial: number;
    entradas: number;
    vendido: number;
    mermas: number;
    diferencias: number;
    final: number;
    bajo_minimo: boolean;
    costo_vendido: number;
    costo_mermas: number;
    costo_diferencias: number;
  }[];
  totales?: {
    costo_vendido?: number;
    costo_mermas?: number;
    costo_diferencias?: number;
    compras_monto?: number;
  };
}

/** POST /inventario/asistente. */
export interface InventoryAssistantReply {
  mensaje: string;
  opciones?: string[];
  quedan_mensajes?: number;
}

/** Un producto que gasta un insumo (GET /inventario/insumos/:id/productos). */
export interface SupplyProductLink {
  producto_id: number;
  nombre: string;
  categoria_id: number;
  categoria_nombre: string;
  cantidad: number;
}

/** Una línea de la receta de un producto (GET /inventario/productos/{id}/receta). */
export interface RecipeLine {
  insumo_id: number;
  cantidad: number;
  opcion_id: number | null;
}

export interface RecipeLineInput {
  insumo_id: number;
  cantidad: number;
  opcion_id: number | null;
}

/** POST /reservas desde administración: una renta apartada a nombre de alguien. */
export interface StaffBookingInput {
  espacio_id: number;
  inicio: string;
  duracion_min: number;
  nombre_cliente?: string;
  jugadores?: number;
}

/** Una cuenta abierta (pagar al final) que nadie ha cobrado. */
export interface UnpaidAccount {
  espacio: { id: number; nombre: string; tipo: SpaceType };
  /** Conteo (número) o lista de pedidos, según la versión del back. */
  pedidos:
    | number
    | {
        id: number;
        folio?: string | number;
        total?: string;
        restante?: string;
      }[];
  num_pedidos?: number;
  total: string;
  desde: string;
  horas: number;
  clientes: string[];
  /** El espacio ya se liberó y la cuenta sigue sin pagar: alguien se fue sin pagar. */
  abandonada: boolean;
}

export interface UnpaidAccounts {
  cuentas: UnpaidAccount[];
  total: string;
  abandonadas: number;
}

/** Estado de un espacio: libre, con turno, en gracia o con la cuenta pendiente al terminar. */
export type SpaceOccupancy = "libre" | "ocupada" | "en_gracia" | "por_cobrar";

/** Un espacio en el mapa de disponibilidad (GET /espacios/disponibilidad). */
export interface SpaceAvailability {
  espacio: OrderSpace;
  estado: SpaceOccupancy;
  saldada: boolean;
  inicio: string | null;
  fin_previsto: string | null;
  /** Precio por hora: solo las canchas que se rentan. */
  precio_hora: string | null;
  proxima_reserva: { inicio: string; fin: string; estado: string } | null;
}

export interface SpaceAccountOrder {
  id: string;
  folio: number;
  estado: OrderStatus;
  total: number;
  pago_diferido: boolean;
  pendiente_cobro: boolean;
  cliente: { nombre: string } | null;
  items_resumen: string;
  creado_en: string;
  /** "Esto lo pago yo": el alias de quien dijo que paga este pedido. */
  pagara?: string | null;
}

/** Un abono (dividir por monto o partes) aún sin liquidar. */
export interface SpaceAccountAbono {
  id: string;
  metodo_pago: AccountPaymentMethod;
  monto: number;
  creado_en: string;
}

/** Un grupo de la cuenta por persona (GET /espacios/:id/sesion, GET /espacios/:id/sesiones/:sesionId/cuenta). */
export interface SpaceAccountGroup {
  etiqueta: string;
  participante_id: string | null;
  /** Ids de pedidos del grupo (agrupación por id, nunca por texto). */
  pedidos: string[];
  total: number;
  pagado: number;
  pendiente: number;
}

/** La cuenta de una sesión (abierta o cerrada): sus pedidos y, si el backend lo manda, sus grupos por persona. */
export interface SpaceAccount {
  pedidos: SpaceAccountOrder[];
  /** Opcional: un backend anterior no lo manda y el panel se ve como hoy. */
  grupos?: SpaceAccountGroup[];
  total: number;
  pendiente: number;
  pagado: number;
  saldada: boolean;
  /** Ya recibido en abonos; los pedidos se cobran al cubrir todo. */
  abonado?: number;
  /** Pendiente menos abonado. */
  restante?: number;
  abonos?: SpaceAccountAbono[];
}

/** La sesión abierta de un espacio y su cuenta (GET /espacios/:id/sesion). */
export interface SpaceSessionDetail {
  espacio: OrderSpace;
  estado: SpaceOccupancy;
  saldada: boolean;
  fin_previsto: string | null;
  sesion: {
    id: string;
    estado: string;
    inicio: string;
    fin_previsto: string | null;
    version: number;
  } | null;
  cuenta: SpaceAccount | null;
}

/** La cuenta de una sesión cerrada (GET /espacios/:id/sesiones/:sesionId/cuenta): mismo `cuenta` con `grupos`. */
export interface ClosedSpaceSessionDetail {
  espacio: OrderSpace;
  sesion: NonNullable<SpaceSessionDetail["sesion"]>;
  cuenta: SpaceAccount;
}

export type AccountPaymentMethod = "efectivo" | "terminal";

export interface AccountCollection {
  pedidos_cobrados: number;
  total: string;
  metodo_pago: AccountPaymentMethod;
  monto_recibido: string | null;
  cambio: string;
  /** Lo que sigue sin cobrar de la cuenta: "0.00" si quedó saldada. */
  restante: string;
  propina?: string;
}

export type AbonoMode = "monto" | "partes";

/** POST /espacios/:id/sesion/abonos. */
export interface AccountAbonoResult {
  abono: {
    id: string;
    metodo_pago: AccountPaymentMethod;
    monto: string;
    monto_recibido: string | null;
    cambio: string;
  };
  restante: string;
  propina?: string;
  liquidada: boolean;
  pedidos_cobrados: number;
}

/** Una renta de cancha apartada en mostrador, esperando su cobro. */
export interface CounterRental {
  id: string;
  espacio: OrderSpace;
  inicio: string;
  fin: string;
  duracion_min: number;
  monto: string;
  estado: string;
  version: number;
  /** Jugadores de la renta (obligatorios en un boliche); un backend anterior no lo manda. */
  jugadores?: number | null;
  nombre_cliente?: string | null;
}

/** Reserva de cancha del día vista por caja (GET /reservas?fecha=). Algunos campos los completa el backend (vaiinilla_back#112). */
export interface StaffBooking {
  id: string;
  espacio?: { id?: number | string; nombre: string } | null;
  cliente?: { nombre: string } | null;
  inicio: string;
  fin: string;
  monto?: string | null;
  estado: string;
  /** Hora en que vence el apartado en efectivo; null si ya no aplica. */
  expira_en?: string | null;
  version?: number;
  /** Cómo pagó el cliente, si el backend lo manda. */
  metodo_pago?: string | null;
  /** Nombre que puso el personal o el cliente al apartar (lo manda el back en develop). */
  nombre_cliente?: string | null;
  duracion_min?: number;
  /** Pedido de renta; en una pendiente significa que quedó por cobrar (efectivo) o con pago en curso. */
  pedido_id?: string | null;
  /** `cliente` o `mostrador`. */
  canal?: string | null;
  jugadores?: number | null;
}

/** Un intervalo tomado de una cancha en GET /reservas/disponibilidad. */
export interface CourtBusyInterval {
  inicio: string;
  fin: string;
  /** `reserva`, `turno` o `cerrado`. */
  motivo: string;
}

export interface CourtAvailabilityCourt {
  espacio: { id: number; nombre: string; tipo?: string | null };
  precio_hora: string | null;
  rentable: boolean;
  /** Duraciones que respeta el mínimo de la cancha; vacía o ausente con un back anterior. */
  duraciones_min?: number[];
  /** Cuántos juegan como máximo (boliche); null o ausente = el tope del servidor (30). */
  capacidad?: number | null;
  ocupado: CourtBusyInterval[];
}

/** Horario reservable de un día y lo ocupado de cada cancha (GET /reservas/disponibilidad). */
export interface CourtAvailabilityDay {
  fecha: string;
  hoy: string;
  zona_horaria: string;
  apertura: string;
  cierre: string;
  abre: string;
  cierra: string;
  bloque_min: number;
  duraciones_min: number[];
  dias_adelanto: number;
  /** «boliche» nombra pistas; lo demás, canchas. Un backend anterior no lo manda. */
  tipo_establecimiento?: string | null;
  cerrado?: boolean;
  apartado_min?: number;
  ahora: string;
  canchas: CourtAvailabilityCourt[];
}

export interface BookingRefundInput {
  /** 3 a 240 caracteres. */
  motivo: string;
  /** De 0 al total pagado (decimal como texto). */
  monto_reembolso: string;
}

/** Reembolso que devuelve POST /reservas/:id/cancelacion al cancelar una pagada (docs/reservas-cancha.md del back). */
export interface BookingCancelRefund {
  id: string;
  /** `efectivo`, `saldo` o `tarjeta` (la vía del pago). */
  metodo: string;
  monto: string;
  monto_pagado: string;
  /** `ninguna`, `cartera`, `caja` o `devolucion_pendiente`. */
  salida: string;
  /** Saldo del cliente después del reembolso, solo cuando la salida es `cartera`. */
  saldo_nuevo?: string | null;
  creado_en: string;
  devolucion_id?: string | null;
  sesion_caja_id?: string | null;
}

/** Respuesta de la cancelación: la reserva cancelada y su reembolso (`null` si no hubo). */
export type CancelledBooking = StaffBooking & {
  reembolso?: BookingCancelRefund | null;
};

/** Fila del reporte GET /reservas/reembolsos (registro solo de inserción). */
export interface BookingRefund {
  id: string;
  reserva_id: string;
  espacio?: { nombre: string } | null;
  cliente?: { nombre: string } | null;
  monto: string;
  metodo: string;
  motivo: string;
  rol: string;
  por?: { nombre: string } | null;
  sesion_caja_id?: string | null;
  /** `devolucion_pendiente` cuando no había caja abierta o fue tarjeta. */
  salida?: string | null;
  creado_en: string;
}

export interface CounterRentalPayment {
  reserva: CounterRental;
  cobro: { monto_recibido: string; cambio: string } | null;
}

export interface BookingSettings {
  apertura: string;
  cierre: string;
  dias_adelanto: number;
  zona_horaria: string;
}

export interface BookingSettingsInput {
  apertura: string;
  cierre: string;
  dias_adelanto: number;
}

export type StripeOnboardingStatus =
  "pendiente" | "en_revision" | "habilitada" | "restringida" | "deshabilitada";

export interface PlatformStripeSummary {
  stripe_account_id: string;
  stripe_enabled: boolean;
  estado_onboarding: StripeOnboardingStatus;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  details_submitted: boolean;
  requisitos_actuales: Record<string, unknown>;
  capacidades: Record<string, unknown>;
  razon_deshabilitacion: string | null;
  livemode: boolean;
  pasar_comision_al_cliente?: boolean;
}

/** La tarjeta del negocio vista por su dueño (GET /stripe/configuracion). */
export interface TenantCardPayments {
  stripe_enabled: boolean;
  stripe_account_id: string;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  estado_onboarding: StripeOnboardingStatus;
  /** Si es true, el pago con tarjeta suma la comisión al precio; si no, el cliente paga el de mostrador. */
  pasar_comision_al_cliente?: boolean;
  /** Aprobación de la plataforma (back #266). Un back anterior no la manda. */
  aprobacion_plataforma?: CardPlatformApproval;
}

/** Aprobación de la plataforma para cobrar con tarjeta. `estado: null` = nunca aprobada. */
export interface CardPlatformApproval {
  estado: "aprobada" | "revocada" | null;
  vigente: boolean;
  /** `backfill` = heredada de la migración 217, no la decidió una persona. */
  origen?: "plataforma" | "backfill" | null;
  aprobada_en?: string | null;
  revocada_en?: string | null;
}

export interface CardApprovalHistoryEntry {
  id: string;
  accion: "aprobar" | "revocar" | "backfill" | (string & {});
  actor_tipo?: string | null;
  autoridad_id?: string | null;
  estado_antes?: "aprobada" | "revocada" | null;
  estado_despues?: "aprobada" | "revocada" | null;
  stripe_enabled_antes?: boolean | null;
  stripe_enabled_despues?: boolean | null;
  motivo?: string | null;
  creado_en: string;
}

/** GET /plataforma/establecimientos/{id}/stripe/aprobacion (solo Super Admin). */
export interface PlatformCardApproval {
  establecimiento_id: string;
  tipo?: string;
  /** Solo las cafeterías se pueden aprobar. */
  aprobable: boolean;
  aprobacion: CardPlatformApproval;
  stripe: StripePlatformConfiguration | null;
  historial?: CardApprovalHistoryEntry[];
}

/** POST .../stripe/aprobacion y .../aprobacion/revocar. */
export interface PlatformCardApprovalDecision {
  establecimiento_id: string;
  cambio: boolean;
  aprobacion: CardPlatformApproval;
  stripe: StripePlatformConfiguration | null;
}

export interface StripeOnboarding {
  stripe_account_id: string;
  account_link_url: string;
  account_link_expires_at: number;
  estado_onboarding: StripeOnboardingStatus;
  charges_enabled: boolean;
  payouts_enabled: boolean;
}

export interface StripePlatformConfiguration {
  stripe_enabled: boolean;
  stripe_account_id: string;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  estado_onboarding: StripeOnboardingStatus;
  pasar_comision_al_cliente?: boolean;
  aprobacion_plataforma?: CardPlatformApproval;
}

export interface PlatformEstablishment {
  id: string;
  nombre: string;
  slug: string;
  zona_horaria: string;
  hora_cierre_forzado: string;
  identificador_cliente_etiqueta: string;
  identificador_cliente_obligatorio: boolean;
  /** Vaiinilla fijó el tipo: el negocio no lo puede cambiar. Un backend anterior no lo manda. */
  tipo_bloqueado?: boolean;
  descripcion?: string | null;
  imagen_url?: string | null;
  direccion?: string | null;
  horario?: string | null;
  latitud?: number | null;
  longitud?: number | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  tiktok_url?: string | null;
  whatsapp_url?: string | null;
  sitio_web_url?: string | null;
  tipo?: EstablishmentType;
  estado: "activo" | "suspendido";
  suspendido_en: string | null;
  motivo_suspension: string | null;
  creado_en: string;
  stripe?: PlatformStripeSummary | null;
}

export interface EstablishmentInput {
  nombre: string;
  slug: string;
  zona_horaria: string;
  hora_cierre_forzado: string;
  identificador_cliente_etiqueta?: string;
  identificador_cliente_obligatorio?: boolean;
  tipo_bloqueado?: boolean;
  descripcion?: string | null;
  imagen_url?: string | null;
  direccion?: string | null;
  horario?: string | null;
  latitud?: number | null;
  longitud?: number | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  tiktok_url?: string | null;
  whatsapp_url?: string | null;
  sitio_web_url?: string | null;
  tipo?: EstablishmentType;
}

export type EstablishmentType = "cafeteria" | "restaurante" | "padel";

export interface CatalogCategory {
  id: number;
  nombre: string;
  orden: number;
  /** Con `incluir_archivados` el back puede mandar las archivadas. */
  archivada?: boolean;
}

export interface CatalogOption {
  id: number;
  nombre: string;
  precio_extra: string;
}

export interface CatalogOptionGroup {
  id: number;
  nombre: string;
  min_selecciones: number;
  max_selecciones: number;
  opciones: CatalogOption[];
}

export interface CatalogProduct {
  id: number;
  categoria_id: number;
  estacion_preparacion: "cocina" | "caja";
  nombre: string;
  descripcion: string | null;
  ingredientes: string | null;
  alergenos: string | null;
  tiempo_estimado_min: number;
  precio_mostrador: string;
  precio_digital: string;
  disponible: boolean;
  imagen_url: string | null;
  grupos_opcion: CatalogOptionGroup[];
  /** Solo llega con `incluir_archivados` (admin): el producto salió del menú pero se puede restaurar. */
  archivado?: boolean;
}

export interface CatalogResponse {
  categorias: CatalogCategory[];
  productos: CatalogProduct[];
}

export interface CatalogOptionInput {
  id?: number;
  nombre: string;
  precio_extra: string;
}

export interface CatalogOptionGroupInput {
  id?: number;
  nombre: string;
  min_selecciones: number;
  max_selecciones: number;
  opciones: CatalogOptionInput[];
}

export interface CatalogProductInput {
  categoria_id: number;
  estacion_preparacion: "cocina" | "caja";
  nombre: string;
  descripcion: string | null;
  ingredientes: string | null;
  alergenos: string | null;
  tiempo_estimado_min: number;
  precio_mostrador: string;
  disponible: boolean;
  grupos_opcion: CatalogOptionGroupInput[];
}

export interface CatalogCategoryInput {
  nombre: string;
  orden: number;
}

export type RefundMethod = "efectivo" | "terminal" | "otro";

/** Dinero que el negocio debe regresar a mano; Caja lo confirma al devolverlo. */
/** Una página de devoluciones pendientes; `totalItems` es null si el back no manda el total. */
export interface PendingRefundsPage {
  data: PendingRefund[];
  totalItems: number | null;
}

export interface PendingRefund {
  id: string;
  origen:
    | "sobrante_cuenta"
    | "rechazo_articulo"
    | "cancelacion"
    | "reserva_cancelada";
  espacio_id: number | null;
  pedido_id: string | null;
  /** efectivo, terminal, saldo o una mezcla ("efectivo+terminal"). */
  metodo_original: string;
  monto: string;
  estado: "pendiente" | "devuelta";
  creado_en: string;
  metodo_devolucion: RefundMethod | null;
  nota: string | null;
  devuelta_en: string | null;
}

/** Respuesta de quitar un artículo: cómo se devuelve lo que ya se pagó. */
export interface ItemRejectionResult {
  rechazo: {
    pedido_item_id: number;
    motivo: string;
    monto: string;
    /** ninguno: no se había pagado; efectivo: salió del cajón; stripe: reembolso; manual: tarea de Caja. */
    metodo_reembolso: "ninguno" | "efectivo" | "stripe" | "manual";
    stripe_refund_id: string | null;
  };
  /** Solo con metodo_reembolso = manual: la devolución que Caja debe entregar y confirmar. */
  devolucion?: PendingRefund | null;
}

/** VILLO (#237): dispositivo de voz en una mesa. El token nunca viene aquí, solo su estado. */
export interface VilloDevice {
  id: string;
  nombre: string;
  estado: "activo" | "revocado";
  espacio: { id: number; nombre: string | null } | null;
  token: {
    emitido: boolean;
    vigente: boolean;
    emitido_en: string | null;
    expira_en: string | null;
  };
  ultimo_uso_en: string | null;
  ultima_alerta_en: string | null;
  revocado_en: string | null;
  motivo_revocacion: string | null;
  creado_en: string;
  version: number;
}

/** Respuesta de POST /villo/dispositivos/:id/token. El token se muestra una sola vez. */
export interface VilloDeviceTokenIssued {
  token: string;
  expira_en: string;
  dispositivo: VilloDevice;
}

export interface VilloDeviceAlert {
  id: string;
  /** ip_nueva o fuera_de_horario (el backend puede agregar más). */
  tipo: string;
  creado_en: string;
}

export interface VilloDeviceUpdateInput {
  nombre?: string;
  espacio_id?: number | null;
  version_esperada?: number;
}

/** GET/PUT /hotel/configuracion (vaiinilla_back docs/hotel.md). `activo` es false si el negocio no es hotel. */
export interface HotelSettings {
  activo: boolean;
  cargo_habitacion_activo: boolean;
  tarjeta_al_pedir: boolean;
  codigo_entrega_activo: boolean;
  cocina_desde: string | null;
  cocina_hasta: string | null;
  solicitudes_activas: boolean;
  no_molestar_activo: boolean;
  hora_checkout: string | null;
  salida_tardia_hora: string | null;
  salida_tardia_precio: string | null;
}

/** Lo que acepta PUT /hotel/configuracion: todo menos `activo`; `hora_checkout` no admite null. */
export type HotelSettingsInput = Partial<
  Omit<HotelSettings, "activo" | "hora_checkout">
> & {
  hora_checkout?: string;
};

/** GET /hotel/resumen (admin). */
export interface HotelSummary {
  habitaciones: {
    total: number;
    ocupadas: number;
    por_limpiar: number;
    sin_molestar: number;
  };
  room_service: {
    pedidos_hoy: number;
    ventas_hoy: string | null;
    pedidos_a_cuartos: number;
    en_cocina_ahora: number;
  };
  solicitudes: { abiertas: number; mas_vieja_desde: string | null };
  lo_mas_pedido: { producto: string; cantidad: number }[];
  llegadas_hoy: number;
  salidas_hoy: {
    estancia_id: string;
    huesped_nombre: string | null;
    habitacion: { id: number; nombre: string } | null;
    salida_prevista: string | null;
  }[];
  consultado_en: string | null;
}

/** Una fila de GET /habitaciones; `qr_*` solo llegan a admin. */
export interface HotelRoom {
  id: number;
  nombre: string;
  piso: number | null;
  categoria: string | null;
  limpieza: "lista" | "por_limpiar";
  ocupada: boolean;
  no_molestar: boolean;
  estancia: {
    id: string;
    huesped_nombre: string | null;
    salida_prevista: string | null;
  } | null;
  solicitudes_abiertas: number;
  pedidos_en_curso: number;
  qr_token?: string | null;
  qr_url?: string | null;
}

/** POST /habitaciones/lote. */
export interface HotelRoomBatchInput {
  prefijo: string;
  desde: number;
  hasta: number;
  piso?: number | null;
  categoria?: string | null;
}

export interface HotelRoomBatchResult {
  solicitadas: number;
  creadas: number;
  convertidas: number;
  omitidas: string[];
}

/** Estado de una estancia (vaiinilla_back estancias.service). */
export type HotelStayStatus = "reservada" | "en_casa" | "salio" | "cancelada";

export type HotelChargeCategory = "minibar" | "spa" | "salida_tardia" | "otro";

/** Un cargo manual de recepción (POST /estancias/:id/cargos). */
export interface HotelStayCharge {
  id: number;
  concepto: string;
  categoria: HotelChargeCategory;
  monto: string;
  creado_en: string | null;
}

/** Un pedido de room service ligado a la estancia; `por_cobrar` se cobra en el check-out. */
export interface HotelStayOrder {
  id: string;
  folio: string | null;
  estado: string;
  total: string;
  items_resumen: string | null;
  por_cobrar: boolean;
  creado_en: string | null;
}

/** Estancia plana de GET /estancias y GET /estancias/:id. `cargos` y `pedidos` solo vienen llenos en el detalle y las altas. */
export interface HotelStay {
  id: string;
  estado: HotelStayStatus;
  huesped: string;
  contacto: string | null;
  codigo: string | null;
  espacio_id: number;
  espacio_nombre: string;
  piso: number | null;
  categoria: string | null;
  entrada: string;
  salida: string;
  noches: number;
  salida_prevista: string | null;
  tarifa_noche: string | null;
  no_molestar: boolean;
  total: string;
  cuenta: {
    noches_total: string;
    cargos_total: string;
    pedidos_total: string;
    total: string;
    pedidos_pendientes: number;
  };
  metodo_cobro: "efectivo" | "tarjeta" | null;
  total_cobrado: string | null;
  cargos: HotelStayCharge[];
  pedidos: HotelStayOrder[];
  version: number;
}

/** GET /estancias: `hoy` es el día del hotel, no el del navegador. */
export interface HotelStayList {
  hoy: string;
  estancias: HotelStay[];
  limit: number | null;
  offset: number;
  hay_mas: boolean;
}

/**
 * POST /estancias (check-in en recepción). Sin `entrada` el servidor usa el día del hotel y la
 * estancia queda en casa; se mandan `noches` (no `salida`) para no depender del reloj del navegador.
 */
export interface HotelCheckInInput {
  espacio_id: number;
  huesped_nombre: string;
  contacto?: string;
  noches: number;
  tarifa_noche: string;
}

/** POST /estancias/:id/cargos. */
export interface HotelChargeInput {
  concepto: string;
  monto: string;
  categoria: HotelChargeCategory;
}

/** POST /estancias/:id/checkout: la app no cobra, registra con qué pagó el huésped. */
export interface HotelCheckoutInput {
  metodo_pago: "efectivo" | "tarjeta";
  total_esperado: string;
  version_esperada: number;
}

export type HotelRequestType =
  "toallas" | "almohadas" | "limpieza" | "cargador" | "salida_tardia" | "otro";
export type HotelRequestStatus =
  "pendiente" | "tomada" | "resuelta" | "cancelada";

/** GET /solicitudes-hotel (el personal ve las abiertas de todo el hotel). */
export interface HotelRequest {
  id: string;
  estancia_id: string;
  habitacion: { id: number; nombre: string; piso: number | null } | null;
  tipo: HotelRequestType;
  cantidad: number;
  nota: string | null;
  estado: HotelRequestStatus;
  huesped: { nombre: string } | null;
  tomada_por: { usuario_id: string | null; nombre: string } | null;
  creado_en: string | null;
  tomada_en: string | null;
  cerrada_en: string | null;
  version: number;
}

/** Cliente que devuelve GET /wallets/clientes (búsqueda de Caja; cajero o admin). */
export interface WalletClient {
  usuario_id: string;
  nombre: string;
  identificador_cliente: string | null;
  correo_enmascarado: string | null;
  ultimo_pedido_en: string | null;
  /** Saldo antes de recargar; "0.00" si no tiene cartera en este negocio. */
  saldo: string;
}

/** Un movimiento de la cartera de un cliente (GET /wallets/:usuarioId). `monto` lleva signo. */
export interface WalletClientMovement {
  id: string;
  tipo: string;
  descripcion: string;
  monto: string;
  saldo_posterior: string;
  pedido_id: string | null;
  pedido_folio: number | null;
  lugar: string | null;
  resumen_productos: string | null;
  creado_en: string;
}

export interface WalletClientDetail {
  cliente: {
    usuario_id: string;
    nombre: string;
    identificador_cliente: string | null;
  };
  wallet: {
    id: string | null;
    usuario_id: string;
    establecimiento_id: string;
    saldo: string;
    actualizado_en: string | null;
    /** Con «Pagar con saldo» apagado: el saldo se conserva, pero no se gasta ni se recarga. */
    saldo_congelado: boolean;
  };
  movimientos: WalletClientMovement[];
}

/** Respuesta 201 de POST /wallets/:usuarioId/recargas-efectivo. */
export interface WalletCashRecharge {
  usuario_id: string;
  saldo_anterior: string;
  recarga: string;
  saldo_nuevo: string;
  movimiento_id: string;
  sesion_caja_id: string;
}

/**
 * Lo que el admin de Escuela manda a PATCH /establecimiento/configuracion (vaiinilla_back
 * docs/padres-hijos.md). `codigo_union`: 'generar' crea uno nuevo, null lo quita, ausente no lo toca.
 */
export interface SchoolSettingsInput {
  codigo_union?: "generar" | null;
  union_requiere_codigo?: boolean;
  tutores_requieren_aprobacion?: boolean;
  recarga_minima?: string;
  recarga_maxima?: string;
  dias_adelanto_pedido?: number;
  hora_corte_pedido?: string | null;
  hora_corte_cancelacion?: string | null;
}

/** GET /menu-dias: el "hoy" de la escuela, el menú de cada fecha y los días sin servicio. */
export interface SchoolMenuDays {
  programacion: { hoy: string; dias_adelanto_pedido?: number };
  dias: { fecha: string; producto_ids: number[] }[];
  sin_servicio: { fecha: string; motivo: string }[];
}

/** PUT /menu-dias/:fecha/sin-servicio. */
export interface SchoolDayClosure {
  fecha: string;
  motivo: string;
  cancelados: number;
  devuelto: string;
  sin_cancelar: { pedido_id: string; code?: string }[];
}

/** GET /menu-dias/:fecha/apartados (solo lo que usa el admin). */
export interface SchoolReservedDay {
  fecha: string;
  pedidos: number;
  sin_servicio: string | null;
  productos: {
    producto_id: number;
    nombre: string;
    cantidad: number;
    pedidos: number;
  }[];
}

/** Un alumno del padrón. */
export interface SchoolRosterStudent {
  matricula: string;
  nombre: string | null;
  grupo: string | null;
}

/** GET /padron. */
export interface SchoolRoster {
  total: number;
  alumnos: SchoolRosterStudent[];
}

export interface SchoolPerson {
  nombre: string | null;
  email: string | null;
}

export interface SchoolStudentRef {
  usuario_id?: string | null;
  nombre: string | null;
  matricula: string | null;
  grupo: string | null;
  tiene_cuenta?: boolean;
}

/** GET /solicitudes-tutela: un tutor que espera a la escuela. */
export interface SchoolGuardianRequest {
  tutela_id: string;
  tutor: SchoolPerson;
  alumno: SchoolStudentRef;
  en_padron: boolean;
  otros_tutores: number;
}

/** GET /solicitudes-tutela/tutores: una tutela aprobada. */
export interface SchoolGuardianship {
  tutela_id: string;
  principal: boolean;
  tutor: SchoolPerson;
  alumno: SchoolStudentRef;
}

/** GET /solicitudes-alumno: una devolución de saldo o una baja que espera a la escuela. */
export interface SchoolStudentRequest {
  id: string;
  /** 'devolucion' o 'baja_datos'; un tipo nuevo del servidor se omite en pantalla. */
  tipo: string;
  /** 'efectivo' o 'transferencia'. */
  como_devolver: string | null;
  nota: string | null;
  saldo_al_pedir: string | null;
  saldo_actual: string | null;
  tutor: SchoolPerson;
  alumno: SchoolStudentRef;
}
