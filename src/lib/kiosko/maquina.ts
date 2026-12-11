/*
 * Flujo del kiosko de recarga, como máquina de estados pura (sin React, sin red, sin hardware),
 * para probarla sola. La página (src/pages/kiosko-page.tsx) le manda eventos: lo que toca la
 * persona, lo que lee el lector QR, lo que avisan los aceptadores (ESP32) y lo que responde el
 * back, y la máquina dice en qué paso va.
 *
 * Flujo (lo pidió Saul el 11 dic 2026):
 *   reposo → traje → [pago, si KIOSKO_PAGO_TARJETA] → qr → dinero ⇄ confirmar → procesando
 *   → listo → siguiente → (nadie en un rato) quitando → reposo
 * Con tarjeta (detrás de la bandera): qr → tarjeta (elige monto y pasa la tarjeta) → procesando.
 *
 * La máquina no da cambio ni devuelve dinero: una vez que entró un billete, el flujo ya no se
 * puede cancelar, solo confirmar (a mano o solo, por inactividad) o seguir metiendo dinero.
 */

export type Paso =
  | 'reposo'
  | 'traje'
  | 'pago'
  | 'qr'
  | 'dinero'
  | 'tarjeta'
  | 'confirmar'
  | 'procesando'
  | 'listo'
  | 'siguiente'
  | 'quitando'
  | 'error';

export type MetodoPago = 'efectivo' | 'tarjeta';

export interface ClienteKiosko {
  usuarioId: string;
  /** Nombre y una inicial («Ana G.»): la pantalla es pública. */
  nombreCorto: string;
  /** Saldo antes de recargar, "80.00". */
  saldo: string;
}

export interface Deposito {
  /** Id único del evento que manda el aceptador (ESP32); un reintento con el mismo id no suma dos veces. */
  id: string;
  tipo: 'billete' | 'moneda';
  centavos: number;
}

export interface ErrorKiosko {
  mensaje: string;
  /** Hay dinero ya recibido: el error no puede terminar en cancelar, solo en reintentar. */
  conDinero: boolean;
}

export interface EstadoKiosko {
  paso: Paso;
  metodo: MetodoPago | null;
  cliente: ClienteKiosko | null;
  depositos: Deposito[];
  /** Monto elegido para pagar con tarjeta, en centavos. */
  montoTarjetaCentavos: number | null;
  /** Llave de idempotencia de la recarga: se crea al confirmar y se reusa en cada reintento. */
  llave: string | null;
  saldoNuevo: string | null;
  /** Aviso corto en el paso actual (QR que no es de vaiinilla, cliente no encontrado). */
  aviso: string | null;
  error: ErrorKiosko | null;
  /** Veces que volvió a dinero desde confirmar (Vaini vuelve a sacar la caja). */
  vueltas: number;
  /** Cuántos depósitos había al entrar al paso de dinero esta vez. */
  depositosAlEntrar: number;
}

export type EventoKiosko =
  | { tipo: 'INICIAR'; pagoConTarjeta: boolean }
  | { tipo: 'TRAJE_LISTO'; pagoConTarjeta: boolean }
  | { tipo: 'ELEGIR_PAGO'; metodo: MetodoPago }
  | { tipo: 'QR_LEIDO'; cliente: ClienteKiosko }
  | { tipo: 'QR_INVALIDO'; aviso: string }
  | { tipo: 'NO_SOY_YO' }
  | { tipo: 'DEPOSITO'; deposito: Deposito }
  | { tipo: 'TERMINAR' }
  | { tipo: 'AGREGAR_MAS' }
  | { tipo: 'CONFIRMAR'; llave: string }
  | { tipo: 'ELEGIR_MONTO_TARJETA'; centavos: number }
  | { tipo: 'TARJETA_COBRADA'; llave: string }
  | { tipo: 'ABONO_OK'; saldoNuevo: string }
  | { tipo: 'ABONO_FALLO'; mensaje: string }
  | { tipo: 'REINTENTAR' }
  | { tipo: 'FESTEJO_TERMINADO' }
  | { tipo: 'CANCELAR' }
  | { tipo: 'INACTIVIDAD'; llave: string }
  | { tipo: 'QUITADO' };

/** Segundos sin que nadie toque antes de que el kiosko avance solo (fáciles de ajustar). */
export const TIEMPOS = {
  /** Duración de las acciones de Vaini que el flujo espera (acciones.json del modelo). */
  ponerseTraje: 1.6,
  quitarseTraje: 1.6,
  /** Cuánto se queda festejando con el mensaje de saldo actualizado antes de «¡El que sigue!». */
  festejo: 4.5,
  /** Sin elegir forma de pago, sin escanear o sin meter nada: se quita el traje y vuelve al reposo. */
  sinActividad: 45,
  /** Con dinero adentro y sin tocar nada: pasa solo a confirmar. */
  dineroQuieto: 60,
  /** En confirmar sin tocar nada: confirma solo (el dinero ya está en la caja y no hay cambio). */
  confirmarSolo: 30,
  /** «¡El que sigue!» sin que nadie toque: se quita el traje y vuelve a sus escenas. */
  siguiente: 20,
  /** Error con dinero: reintenta solo cada tanto. */
  reintento: 15,
} as const;

export const ESTADO_INICIAL: EstadoKiosko = {
  paso: 'reposo',
  metodo: null,
  cliente: null,
  depositos: [],
  montoTarjetaCentavos: null,
  llave: null,
  saldoNuevo: null,
  aviso: null,
  error: null,
  vueltas: 0,
  depositosAlEntrar: 0,
};

export function totalCentavos(estado: Pick<EstadoKiosko, 'depositos' | 'metodo' | 'montoTarjetaCentavos'>): number {
  if (estado.metodo === 'tarjeta') return estado.montoTarjetaCentavos ?? 0;
  return estado.depositos.reduce((suma, deposito) => suma + deposito.centavos, 0);
}

function limpio(paso: Paso): EstadoKiosko {
  return { ...ESTADO_INICIAL, paso };
}

/** El primer paso después de ponerse el traje (o de «Iniciar recarga» en «¡El que sigue!»). */
function primerPaso(pagoConTarjeta: boolean): Pick<EstadoKiosko, 'paso' | 'metodo'> {
  return pagoConTarjeta ? { paso: 'pago', metodo: null } : { paso: 'qr', metodo: 'efectivo' };
}

export function kioskoReducer(estado: EstadoKiosko, evento: EventoKiosko): EstadoKiosko {
  switch (evento.tipo) {
    case 'INICIAR':
      if (estado.paso === 'reposo') return { ...limpio('traje') };
      // En «¡El que sigue!» ya trae el traje puesto: se salta ponérselo.
      if (estado.paso === 'siguiente') return { ...ESTADO_INICIAL, ...primerPaso(evento.pagoConTarjeta) };
      return estado;

    case 'TRAJE_LISTO':
      if (estado.paso !== 'traje') return estado;
      return { ...estado, ...primerPaso(evento.pagoConTarjeta) };

    case 'ELEGIR_PAGO':
      if (estado.paso !== 'pago') return estado;
      return { ...estado, paso: 'qr', metodo: evento.metodo, aviso: null };

    case 'QR_LEIDO':
      if (estado.paso !== 'qr') return estado;
      return {
        ...estado,
        paso: estado.metodo === 'tarjeta' ? 'tarjeta' : 'dinero',
        cliente: evento.cliente,
        aviso: null,
      };

    case 'QR_INVALIDO':
      if (estado.paso !== 'qr') return estado;
      return { ...estado, aviso: evento.aviso };

    case 'NO_SOY_YO':
      // Solo mientras no haya dinero: después ya no se puede cambiar a quién va.
      if ((estado.paso === 'dinero' && estado.depositos.length === 0) || (estado.paso === 'tarjeta' && estado.llave === null)) {
        return { ...estado, paso: 'qr', cliente: null, montoTarjetaCentavos: null, aviso: null };
      }
      return estado;

    case 'DEPOSITO': {
      // Un billete que llega tarde (ya en confirmar o en un error) también cuenta: ya está en la caja.
      if (!['dinero', 'confirmar', 'error'].includes(estado.paso) || estado.metodo !== 'efectivo') return estado;
      if (estado.depositos.some((deposito) => deposito.id === evento.deposito.id)) return estado;
      if (!Number.isInteger(evento.deposito.centavos) || evento.deposito.centavos <= 0) return estado;
      return { ...estado, depositos: [...estado.depositos, evento.deposito] };
    }

    case 'TERMINAR':
      if (estado.paso !== 'dinero' || estado.depositos.length === 0) return estado;
      return { ...estado, paso: 'confirmar' };

    case 'AGREGAR_MAS':
      if (estado.paso !== 'confirmar') return estado;
      return { ...estado, paso: 'dinero', vueltas: estado.vueltas + 1, depositosAlEntrar: estado.depositos.length };

    case 'CONFIRMAR':
      if (estado.paso !== 'confirmar' || totalCentavos(estado) <= 0) return estado;
      return { ...estado, paso: 'procesando', llave: estado.llave ?? evento.llave, error: null };

    case 'ELEGIR_MONTO_TARJETA':
      if (estado.paso !== 'tarjeta' || estado.llave !== null) return estado;
      return { ...estado, montoTarjetaCentavos: evento.centavos > 0 ? evento.centavos : null };

    case 'TARJETA_COBRADA':
      // Con tarjeta, la terminal es la confirmación: no hay paso aparte de confirmar.
      if (estado.paso !== 'tarjeta' || !estado.montoTarjetaCentavos) return estado;
      return { ...estado, paso: 'procesando', llave: estado.llave ?? evento.llave };

    case 'ABONO_OK':
      if (estado.paso !== 'procesando') return estado;
      return { ...estado, paso: 'listo', saldoNuevo: evento.saldoNuevo, error: null };

    case 'ABONO_FALLO':
      if (estado.paso !== 'procesando') return estado;
      return { ...estado, paso: 'error', error: { mensaje: evento.mensaje, conDinero: totalCentavos(estado) > 0 } };

    case 'REINTENTAR':
      if (estado.paso !== 'error' || !estado.llave) return estado;
      return { ...estado, paso: 'procesando', error: null };

    case 'FESTEJO_TERMINADO':
      if (estado.paso !== 'listo') return estado;
      return { ...limpio('siguiente') };

    case 'CANCELAR':
      // Cancelar solo se puede mientras no haya dinero de por medio.
      if (['pago', 'qr'].includes(estado.paso) || (estado.paso === 'dinero' && estado.depositos.length === 0)) {
        return limpio('quitando');
      }
      if (estado.paso === 'tarjeta' && estado.llave === null) return limpio('quitando');
      if (estado.paso === 'error' && !estado.error?.conDinero) return limpio('quitando');
      return estado;

    case 'INACTIVIDAD':
      switch (estado.paso) {
        case 'pago':
        case 'qr':
        case 'tarjeta':
          return kioskoReducer(estado, { tipo: 'CANCELAR' });
        case 'dinero':
          return estado.depositos.length > 0 ? { ...estado, paso: 'confirmar' } : limpio('quitando');
        case 'confirmar':
          return kioskoReducer(estado, { tipo: 'CONFIRMAR', llave: evento.llave });
        case 'error':
          return estado.error?.conDinero ? kioskoReducer(estado, { tipo: 'REINTENTAR' }) : limpio('quitando');
        case 'siguiente':
          return limpio('quitando');
        default:
          return estado;
      }

    case 'QUITADO':
      if (estado.paso !== 'quitando') return estado;
      return limpio('reposo');
  }
}

/** Cuántos segundos espera cada paso antes de mandar INACTIVIDAD, o null si no espera. */
export function esperaInactividad(estado: EstadoKiosko): number | null {
  switch (estado.paso) {
    case 'pago':
    case 'qr':
    case 'tarjeta':
      return TIEMPOS.sinActividad;
    case 'dinero':
      return estado.depositos.length > 0 ? TIEMPOS.dineroQuieto : TIEMPOS.sinActividad;
    case 'confirmar':
      return TIEMPOS.confirmarSolo;
    case 'error':
      return estado.error?.conDinero ? TIEMPOS.reintento : TIEMPOS.sinActividad;
    case 'siguiente':
      return TIEMPOS.siguiente;
    default:
      return null;
  }
}

/** Si los aceptadores de billetes y monedas deben estar abiertos (línea de inhibición del ESP32). */
export function aceptaDinero(estado: EstadoKiosko): boolean {
  return estado.paso === 'dinero' && estado.metodo === 'efectivo' && estado.cliente !== null;
}

/** "$1,250.00" a partir de centavos. */
export function formatoPesos(centavos: number): string {
  const pesos = Math.trunc(centavos / 100);
  const resto = Math.abs(centavos % 100);
  return `$${pesos.toLocaleString('es-MX')}.${String(resto).padStart(2, '0')}`;
}

/** "80.00" → centavos. */
export function centavosDe(monto: string): number {
  const [pesos = '0', fraccion = ''] = monto.trim().split('.');
  return Number(pesos) * 100 + Number((fraccion + '00').slice(0, 2));
}

/** Centavos → "80.00", como los manda el back. */
export function montoDe(centavos: number): string {
  return `${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`;
}
